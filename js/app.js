import {
  ANSWER_KEY_STUDENT_NO,
  initStudents,
  findStudentByNo,
  saveCustomStudentName,
  getAnswerKey,
  saveAnswerKey,
  deleteAnswerKey,
  getResults,
  addResult,
  clearResultsKeepAnswerKey
} from './students.js';
import { CameraScanner } from './camera.js';

const desktopView = document.getElementById('desktopView');
const mobileApp = document.getElementById('mobileApp');
const threeStepCheckbox = document.getElementById('threeStepCheckbox');

// Pop-up elemanları
const successPopup = document.getElementById('successPopup');
const mandatoryModal = document.getElementById('mandatoryModal');
const mandatoryModalText = document.getElementById('mandatoryModalText');
const btnCloseMandatoryModal = document.getElementById('btnCloseMandatoryModal');

const confirmModal = document.getElementById('confirmModal');
const confirmModalText = document.getElementById('confirmModalText');
const btnConfirmYes = document.getElementById('btnConfirmYes');
const btnConfirmNo = document.getElementById('btnConfirmNo');

// Sekme elemanları
const tabButtons = document.querySelectorAll('.tab-btn');
const tabPanels = {
  key: document.getElementById('tab-key'),
  scan: document.getElementById('tab-scan'),
  results: document.getElementById('tab-results')
};

// Anahtar sekmesi
const btnOpenKeyCam = document.getElementById('btnOpenKeyCam');
const btnCloseKeyCam = document.getElementById('btnCloseKeyCam');
const btnTorchKey = document.getElementById('btnTorchKey');
const keyStageWrap = document.getElementById('keyStageWrap');
const keyVideo = document.getElementById('keyVideo');
const keyProcessCanvas = document.getElementById('keyProcessCanvas');
const keyStepBadge = document.getElementById('keyStepBadge');
const keyOrientBanner = document.getElementById('keyOrientBanner');
const keyStatusText = document.getElementById('keyStatusText');
const keyPreviewCard = document.getElementById('keyPreviewCard');
const keyMetaText = document.getElementById('keyMetaText');
const keyAnswersGrid = document.getElementById('keyAnswersGrid');
const btnDeleteKey = document.getElementById('btnDeleteKey');

// Öğrenci Tarama sekmesi
const manualStudentNameInput = document.getElementById('manualStudentName');
const btnOpenScanCam = document.getElementById('btnOpenScanCam');
const btnCloseScanCam = document.getElementById('btnCloseScanCam');
const btnTorchScan = document.getElementById('btnTorchScan');
const scanStageWrap = document.getElementById('scanStageWrap');
const scanVideo = document.getElementById('scanVideo');
const scanProcessCanvas = document.getElementById('scanProcessCanvas');
const scanStepBadge = document.getElementById('scanStepBadge');
const scanOrientBanner = document.getElementById('scanOrientBanner');
const scanStatusText = document.getElementById('scanStatusText');
const lastScanCard = document.getElementById('lastScanCard');

// Sonuçlar sekmesi
const btnExportCsv = document.getElementById('btnExportCsv');
const btnClearResults = document.getElementById('btnClearResults');
const resultsContainer = document.getElementById('resultsContainer');

let pendingConfirmAction = null;
let successToastTimer = null;

function isMobileDevice() {
  const ua = navigator.userAgent || '';
  const isTouchMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const coarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return isTouchMobile || (coarsePointer && window.innerWidth <= 900);
}

function showSuccessToast(message) {
  successPopup.textContent = message;
  successPopup.classList.remove('hidden');
  if (successToastTimer) clearTimeout(successToastTimer);
  successToastTimer = setTimeout(() => {
    successPopup.classList.add('hidden');
  }, 2600);
}

function showMandatoryAlert(message) {
  mandatoryModalText.textContent = message;
  mandatoryModal.classList.remove('hidden');
}

btnCloseMandatoryModal.addEventListener('click', () => {
  mandatoryModal.classList.add('hidden');
});

function askConfirmation(message, onYes) {
  pendingConfirmAction = onYes;
  confirmModalText.textContent = message;
  confirmModal.classList.remove('hidden');
}

btnConfirmNo.addEventListener('click', () => {
  pendingConfirmAction = null;
  confirmModal.classList.add('hidden');
});

btnConfirmYes.addEventListener('click', () => {
  const fn = pendingConfirmAction;
  pendingConfirmAction = null;
  confirmModal.classList.add('hidden');
  if (typeof fn === 'function') fn();
});

// Kamera örnekleri
const keyScanner = new CameraScanner({
  videoEl: keyVideo,
  canvasEl: keyProcessCanvas,
  stepBadgeEl: keyStepBadge,
  orientBannerEl: keyOrientBanner,
  statusEl: keyStatusText,
  torchBtnEl: btnTorchKey,
  isThreeStepEnabled: () => threeStepCheckbox.checked,
  onVerifiedRead: handleAnswerKeyRead
});

const scanScanner = new CameraScanner({
  videoEl: scanVideo,
  canvasEl: scanProcessCanvas,
  stepBadgeEl: scanStepBadge,
  orientBannerEl: scanOrientBanner,
  statusEl: scanStatusText,
  torchBtnEl: btnTorchScan,
  isThreeStepEnabled: () => threeStepCheckbox.checked,
  onVerifiedRead: handleStudentFormRead
});

function switchTab(tabName) {
  tabButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  Object.entries(tabPanels).forEach(([key, panel]) => {
    panel.classList.toggle('active', key === tabName);
  });

  if (tabName !== 'key') {
    keyScanner.close();
    keyStageWrap.classList.add('hidden');
    btnOpenKeyCam.classList.remove('hidden');
    btnCloseKeyCam.classList.add('hidden');
  }

  if (tabName !== 'scan') {
    scanScanner.close();
    scanStageWrap.classList.add('hidden');
    btnOpenScanCam.classList.remove('hidden');
    btnCloseScanCam.classList.add('hidden');
  }

  if (tabName === 'scan') {
    const key = getAnswerKey();
    if (!key) {
      showMandatoryAlert('Önce cevap anahtarını (000000000) okutup kaydetmelisiniz. Anahtar kaydedilmeden öğrenci formu okutulamaz.');
    }
  }

  if (tabName === 'results') {
    renderResults();
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// Cevap anahtarı okuma işlemi
function handleAnswerKeyRead(reading) {
  if (reading.studentNo !== ANSWER_KEY_STUDENT_NO) {
    showMandatoryAlert(
      `Okunan form cevap anahtarı değil! Cevap anahtarı için öğrenci numarası ${ANSWER_KEY_STUDENT_NO} olmalıdır (Okunan: ${reading.studentNo}).`
    );
    return;
  }

  // Her soruda tek cevap işaretlenmişse anahtar cevabı olur; boşsa null
  const keyAnswers = reading.answers.map((item) =>
    item.selected.length === 1 ? item.selected[0] : null
  );
  const markedQuestionCount = keyAnswers.filter((ans) => ans !== null).length;

  if (markedQuestionCount === 0) {
    showMandatoryAlert('Cevap anahtarında işaretlenmiş soru bulunamadı.');
    return;
  }

  const keyData = {
    studentNo: reading.studentNo,
    answers: keyAnswers,
    markedQuestionCount,
    orientationText: reading.orientationText,
    updatedAt: new Date().toISOString()
  };

  saveAnswerKey(keyData);
  renderAnswerKeyPreview();
  showSuccessToast(`Cevap anahtarı kaydedildi (${markedQuestionCount} soru).`);
}

function renderAnswerKeyPreview() {
  const key = getAnswerKey();
  if (!key) {
    keyPreviewCard.classList.add('hidden');
    keyAnswersGrid.innerHTML = '';
    return;
  }

  keyPreviewCard.classList.remove('hidden');
  keyMetaText.textContent = `Numara: ${key.studentNo} | Değerlendirmeye Alınan Soru Sayısı: ${key.markedQuestionCount}`;

  keyAnswersGrid.innerHTML = key.answers
    .map(
      (ans, idx) => `
      <div class="key-cell">
        <span>${idx + 1}. soru</span>
        <strong>${ans || 'BOŞ'}</strong>
      </div>
    `
    )
    .join('');
}

btnDeleteKey.addEventListener('click', () => {
  askConfirmation('Kayıtlı cevap anahtarını silmek istiyor musunuz?', () => {
    deleteAnswerKey();
    renderAnswerKeyPreview();
    showSuccessToast('Cevap anahtarı silindi. Yeni anahtar okutabilirsiniz.');
  });
});

// Öğrenci formu okuma ve değerlendirme
function evaluateStudentReading(reading, answerKey) {
  let correctCount = 0;
  let wrongCount = 0;
  let emptyCount = 0;
  let duplicateCount = 0;

  const cards = reading.answers.map((item, idx) => {
    const expected = answerKey.answers[idx];
    const sel = item.selected;

    if (sel.length > 1) {
      duplicateCount++;
      return {
        question: item.question,
        given: sel.join('+'),
        expected: expected || '-',
        type: 'duplicate',
        evalText: 'Yanlış',
        colorClass: 'ans-duplicate'
      };
    }

    if (sel.length === 0) {
      emptyCount++;
      return {
        question: item.question,
        given: 'Boş',
        expected: expected || '-',
        type: 'empty',
        evalText: 'Boş',
        colorClass: 'ans-empty'
      };
    }

    const givenAns = sel[0];
    if (expected && givenAns === expected) {
      correctCount++;
      return {
        question: item.question,
        given: givenAns,
        expected,
        type: 'correct',
        evalText: 'Doğru',
        colorClass: 'ans-correct'
      };
    }

    wrongCount++;
    return {
      question: item.question,
      given: givenAns,
      expected: expected || '-',
      type: 'wrong',
      evalText: 'Yanlış',
      colorClass: 'ans-wrong'
    };
  });

  const denom = answerKey.markedQuestionCount > 0 ? answerKey.markedQuestionCount : 25;
  const rawScore = (correctCount / denom) * 100;
  const score = Number(rawScore.toFixed(2));

  return {
    correctCount,
    wrongCount,
    emptyCount,
    duplicateCount,
    score,
    cards
  };
}

function handleStudentFormRead(reading) {
  const answerKey = getAnswerKey();
  if (!answerKey) {
    showMandatoryAlert('Cevap anahtarı kaydedilmeden öğrenci formu okutulamaz. Lütfen önce Anahtar sekmesinden cevap anahtarını tanımlayın.');
    return;
  }

  if (reading.studentNo === ANSWER_KEY_STUDENT_NO) {
    showMandatoryAlert('000000000 numarası yalnızca cevap anahtarı için kullanılır.');
    return;
  }

  const matchedStudent = findStudentByNo(reading.studentNo);
  const manualName = manualStudentNameInput.value.trim();
  let studentName = '';
  let nameStatus = '';

  if (matchedStudent) {
    studentName = matchedStudent.fullName;
    nameStatus = 'Kayıtlı';
  } else if (manualName) {
    studentName = manualName;
    saveCustomStudentName(reading.studentNo, manualName);
    nameStatus = 'Elle Girildi';
  } else {
    studentName = 'Sistemde bulunamadı';
    nameStatus = 'Bulunamadı';
  }

  const evalResult = evaluateStudentReading(reading, answerKey);
  const record = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    studentNo: reading.studentNo,
    studentName,
    nameStatus,
    orientationText: reading.orientationText,
    score: evalResult.score,
    correctCount: evalResult.correctCount,
    wrongCount: evalResult.wrongCount,
    emptyCount: evalResult.emptyCount,
    duplicateCount: evalResult.duplicateCount,
    cards: evalResult.cards,
    scannedAt: new Date().toLocaleString('tr-TR')
  };

  addResult(record);
  renderLastScanCard(record);
  renderResults();
  showSuccessToast(`Okuma tamamlandı • Öğrenci: ${record.studentNo} • Puan: ${record.score}`);
}

function renderLastScanCard(record) {
  lastScanCard.classList.remove('hidden');
  lastScanCard.innerHTML = `
    <h3>Son Okunan Öğrenci Formu</h3>
    <p><strong>No:</strong> ${record.studentNo} | <strong>Ad Soyad:</strong> ${record.studentName}</p>
    <p><strong>Yön:</strong> ${record.orientationText} | <strong>Puan:</strong> ${record.score}</p>
    <div class="summary-stats">
      <span class="stat-chip">Doğru: ${record.correctCount}</span>
      <span class="stat-chip">Yanlış: ${record.wrongCount}</span>
      <span class="stat-chip">Boş: ${record.emptyCount}</span>
      <span class="stat-chip">Mükerrer (Yanlış): ${record.duplicateCount}</span>
    </div>
    <div class="answer-cards">
      ${record.cards
        .map(
          (c) => `
        <div class="ans-card ${c.colorClass}">
          <div>${c.question}. Soru</div>
          <div>${c.given}</div>
          <div>${c.evalText}</div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

function renderResults() {
  const results = getResults();
  if (!results.length) {
    resultsContainer.innerHTML = `<div class="card"><p class="hint">Henüz kaydedilmiş sınav sonucu yok.</p></div>`;
    return;
  }

  resultsContainer.innerHTML = results
    .map(
      (r) => `
      <div class="card">
        <div class="card-row">
          <h3>${r.studentNo} — ${r.studentName}</h3>
          <span class="stat-chip"><strong>Puan: ${r.score}</strong></span>
        </div>
        <p class="hint">Yön: ${r.orientationText} • Tarih: ${r.scannedAt}</p>
        <div class="summary-stats">
          <span class="stat-chip">Doğru: ${r.correctCount}</span>
          <span class="stat-chip">Yanlış: ${r.wrongCount}</span>
          <span class="stat-chip">Boş: ${r.emptyCount}</span>
          <span class="stat-chip">Mükerrer: ${r.duplicateCount}</span>
        </div>
        <div class="answer-cards">
          ${r.cards
            .map(
              (c) => `
            <div class="ans-card ${c.colorClass}">
              <div>${c.question}. Soru</div>
              <div>Seçim: ${c.given} (Anahtar: ${c.expected})</div>
              <div>${c.evalText}</div>
            </div>
          `
            )
            .join('')}
        </div>
      </div>
    `
    )
    .join('');
}

// Türkçe karakter destekli CSV dışa aktarma (UTF-8 BOM)
btnExportCsv.addEventListener('click', () => {
  const results = getResults();
  if (!results.length) {
    showMandatoryAlert('Dışa aktarılacak sonuç bulunmuyor.');
    return;
  }

  const headers = [
    'Öğrenci No',
    'Ad Soyad',
    'Form Yönü',
    'Puan',
    'Doğru Sayısı',
    'Yanlış Sayısı',
    'Boş Sayısı',
    'Mükerrer Sayısı',
    'Tarih',
    'Cevap Detayları'
  ];

  const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

  const rows = results.map((r) => {
    const details = r.cards
      .map((c) => `S${c.question}:${c.given}(${c.evalText})`)
      .join(' | ');
    return [
      r.studentNo,
      r.studentName,
      r.orientationText,
      r.score,
      r.correctCount,
      r.wrongCount,
      r.emptyCount,
      r.duplicateCount,
      r.scannedAt,
      details
    ]
      .map(escapeCsv)
      .join(';');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(';'), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = 'sinav_sonuclari.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  showSuccessToast('Sonuçlar CSV dosyası olarak indirildi.');
});

// Sonuçları silme (cevap anahtarı korunur)
btnClearResults.addEventListener('click', () => {
  askConfirmation(
    'Tüm öğrenci sınav sonuçları silinecek. Cevap anahtarı korunacaktır. Onaylıyor musunuz?',
    () => {
      clearResultsKeepAnswerKey();
      lastScanCard.classList.add('hidden');
      renderResults();
      showSuccessToast('Sonuçlar silindi; cevap anahtarı korundu.');
    }
  );
});

// Kamera butonları
btnOpenKeyCam.addEventListener('click', async () => {
  keyStageWrap.classList.remove('hidden');
  btnOpenKeyCam.classList.add('hidden');
  btnCloseKeyCam.classList.remove('hidden');
  await keyScanner.open();
});

btnCloseKeyCam.addEventListener('click', () => {
  keyScanner.close();
  keyStageWrap.classList.add('hidden');
  btnOpenKeyCam.classList.remove('hidden');
  btnCloseKeyCam.classList.add('hidden');
});

btnTorchKey.addEventListener('click', () => keyScanner.toggleTorch());

btnOpenScanCam.addEventListener('click', async () => {
  if (!getAnswerKey()) {
    showMandatoryAlert('Cevap anahtarı kaydedilmeden öğrenci formu okutulamaz.');
    return;
  }
  scanStageWrap.classList.remove('hidden');
  btnOpenScanCam.classList.add('hidden');
  btnCloseScanCam.classList.remove('hidden');
  await scanScanner.open();
});

btnCloseScanCam.addEventListener('click', () => {
  scanScanner.close();
  scanStageWrap.classList.add('hidden');
  btnOpenScanCam.classList.remove('hidden');
  btnCloseScanCam.classList.add('hidden');
});

btnTorchScan.addEventListener('click', () => scanScanner.toggleTorch());

// Başlangıç
function bootstrap() {
  initStudents();

  if (!isMobileDevice()) {
    desktopView.classList.remove('hidden');
    mobileApp.classList.add('hidden');
    return;
  }

  desktopView.classList.add('hidden');
  mobileApp.classList.remove('hidden');
  renderAnswerKeyPreview();
  renderResults();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

bootstrap();