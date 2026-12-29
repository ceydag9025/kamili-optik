import { processOpticalFrame } from './omr.js';

export class CameraScanner {
  constructor({
    videoEl,
    canvasEl,
    stepBadgeEl,
    orientBannerEl,
    statusEl,
    torchBtnEl,
    isThreeStepEnabled,
    onVerifiedRead
  }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.stepBadgeEl = stepBadgeEl;
    this.orientBannerEl = orientBannerEl;
    this.statusEl = statusEl;
    this.torchBtnEl = torchBtnEl;
    this.isThreeStepEnabled = isThreeStepEnabled;
    this.onVerifiedRead = onVerifiedRead;

    this.stream = null;
    this.track = null;
    this.torchOn = false;
    this.torchSupported = false;
    this.timerId = null;
    this.busy = false;
    this.pausedForCooldown = false;

    this.streak = [];
    this.orientHideTimeout = null;
    this.orientShownAt = 0;
    this.stepBadgeTimeout = null;
  }

  async open() {
    this.resetVerificationState();
    this.hideOrientationBanner();
    this.setStatus('Kamera izni isteniyor...');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.setStatus('Bu tarayıcı kamera erişimini desteklemiyor.');
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      const tracks = this.stream.getVideoTracks();
      this.track = tracks[0] || null;
      this.detectTorchSupport();

      this.setStatus('Kamera aktif. Formun üst kenarı SOLA bakacak şekilde tutun.');
      this.startLoop();
      return true;
    } catch (err) {
      this.setStatus(`Kamera açılamadı: ${err.message || 'Kamera izni reddedildi.'}`);
      return false;
    }
  }

  detectTorchSupport() {
    this.torchOn = false;
    this.torchSupported = false;

    if (!this.track || typeof this.track.getCapabilities !== 'function') {
      if (this.torchBtnEl) {
        this.torchBtnEl.disabled = true;
        this.torchBtnEl.textContent = 'Fener Desteklenmiyor';
      }
      return;
    }

    const caps = this.track.getCapabilities();
    if (caps && caps.torch) {
      this.torchSupported = true;
      if (this.torchBtnEl) {
        this.torchBtnEl.disabled = false;
        this.torchBtnEl.textContent = 'Feneri Aç';
      }
    } else if (this.torchBtnEl) {
      this.torchBtnEl.disabled = true;
      this.torchBtnEl.textContent = 'Fener Desteklenmiyor';
    }
  }

  async toggleTorch() {
    if (!this.track || !this.torchSupported) {
      this.setStatus('Bu cihazda kamera fener kontrolü desteklenmiyor.');
      return;
    }

    try {
      const nextState = !this.torchOn;
      await this.track.applyConstraints({
        advanced: [{ torch: nextState }]
      });
      this.torchOn = nextState;
      if (this.torchBtnEl) {
        this.torchBtnEl.textContent = this.torchOn ? 'Feneri Kapat' : 'Feneri Aç';
      }
    } catch {
      this.setStatus('Fener durumu değiştirilemedi.');
    }
  }

  close() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.orientHideTimeout) {
      clearTimeout(this.orientHideTimeout);
      this.orientHideTimeout = null;
    }
    if (this.stepBadgeTimeout) {
      clearTimeout(this.stepBadgeTimeout);
      this.stepBadgeTimeout = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.track = null;
    this.torchOn = false;
    this.busy = false;
    this.pausedForCooldown = false;
    this.resetVerificationState();
    this.hideOrientationBanner();
    this.setStatus('Kamera kapatıldı.');
  }

  pauseTemporarily(ms = 1800) {
    this.pausedForCooldown = true;
    this.resetVerificationState();
    setTimeout(() => {
      this.pausedForCooldown = false;
    }, ms);
  }

  resetVerificationState() {
    this.streak = [];
    if (this.stepBadgeEl) {
      this.stepBadgeEl.classList.add('hidden');
      this.stepBadgeEl.textContent = '';
    }
  }

  setStatus(msg) {
    if (this.statusEl) this.statusEl.textContent = msg;
  }

  // Yanlış yön uyarısı en az 2 saniye ekranda kalmalı
  showOrientationWarning(msg) {
    if (!this.orientBannerEl) return;
    this.orientBannerEl.textContent = msg;
    this.orientBannerEl.classList.remove('hidden');
    this.orientShownAt = Date.now();

    if (this.orientHideTimeout) {
      clearTimeout(this.orientHideTimeout);
    }
    this.orientHideTimeout = setTimeout(() => {
      this.orientBannerEl.classList.add('hidden');
    }, 2000);
  }

  hideOrientationBanner() {
    if (!this.orientBannerEl) return;
    const elapsed = Date.now() - this.orientShownAt;
    const remaining = Math.max(0, 2000 - elapsed);
    if (remaining === 0) {
      this.orientBannerEl.classList.add('hidden');
    } else {
      if (this.orientHideTimeout) clearTimeout(this.orientHideTimeout);
      this.orientHideTimeout = setTimeout(() => {
        this.orientBannerEl.classList.add('hidden');
      }, remaining);
    }
  }

  // 1/3 ve 2/3 yeşil tik göstergesi 1 saniye görünmeli
  showStepIndicator(text) {
    if (!this.stepBadgeEl) return;
    this.stepBadgeEl.textContent = `✓ ${text}`;
    this.stepBadgeEl.classList.remove('hidden');

    if (this.stepBadgeTimeout) {
      clearTimeout(this.stepBadgeTimeout);
    }
    this.stepBadgeTimeout = setTimeout(() => {
      this.stepBadgeEl.classList.add('hidden');
    }, 1000);
  }

  isSameReading(a, b) {
    if (!a || !b || a.studentNo !== b.studentNo) return false;
    if (!Array.isArray(a.answers) || !Array.isArray(b.answers) || a.answers.length !== b.answers.length) {
      return false;
    }
    for (let i = 0; i < a.answers.length; i++) {
      const selA = a.answers[i].selected.join(',');
      const selB = b.answers[i].selected.join(',');
      if (selA !== selB) return false;
    }
    return true;
  }

  startLoop() {
    if (this.timerId) clearInterval(this.timerId);

    this.timerId = setInterval(() => {
      if (this.busy || this.pausedForCooldown) return;
      if (!this.videoEl || this.videoEl.readyState < 2) return;

      const vw = this.videoEl.videoWidth;
      const vh = this.videoEl.videoHeight;
      if (!vw || !vh) return;

      this.busy = true;
      try {
        // İşlem hızını dengelemek için genişliği en fazla 960 px tut
        const targetW = Math.min(960, vw);
        const targetH = Math.round((vh * targetW) / vw);

        this.canvasEl.width = targetW;
        this.canvasEl.height = targetH;
        const ctx = this.canvasEl.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(this.videoEl, 0, 0, targetW, targetH);

        const result = processOpticalFrame(this.canvasEl);

        if (result.status === 'WRONG_ORIENTATION') {
          this.resetVerificationState();
          this.showOrientationWarning(result.message);
          this.setStatus('Form yanlış yönde tutuluyor.');
          return;
        }

        if (result.status !== 'SUCCESS') {
          this.setStatus(result.message);
          return;
        }

        const threeStep = this.isThreeStepEnabled();
        if (!threeStep) {
          this.resetVerificationState();
          this.pausedForCooldown = true;
          this.onVerifiedRead(result);
          setTimeout(() => {
            this.pausedForCooldown = false;
          }, 1800);
          return;
        }

        // Üç Aşamalı Doğrulama aktif
        if (this.streak.length === 0) {
          this.streak.push(result);
          this.showStepIndicator('1/3');
          this.setStatus('1. okuma tamamlandı (1/3). Formu sabit tutun...');
        } else {
          const prev = this.streak[this.streak.length - 1];
          if (this.isSameReading(prev, result)) {
            this.streak.push(result);
            if (this.streak.length === 2) {
              this.showStepIndicator('2/3');
              this.setStatus('2. okuma tamamlandı (2/3). Son bir okuma...');
            } else if (this.streak.length >= 3) {
              const verified = result;
              this.resetVerificationState();
              this.pausedForCooldown = true;
              this.onVerifiedRead(verified);
              setTimeout(() => {
                this.pausedForCooldown = false;
              }, 2000);
            }
          } else {
            // Farklı sonuç geldi -> baştan başlat
            this.streak = [result];
            this.showStepIndicator('1/3');
            this.setStatus('Okuma sonuçları uyuşmadı, üç aşamalı doğrulama yeniden başlatıldı (1/3).');
          }
        }
      } finally {
        this.busy = false;
      }
    }, 350);
  }
}