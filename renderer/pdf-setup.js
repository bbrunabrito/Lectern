'use strict';
// Aponta o pdf.js para o worker local (o CSP não permite script inline).
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
