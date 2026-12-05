// js/earlysettlement.js - Early Settlement Calculator
// Extracted from app.js for isolation — all early settlement UI logic lives here.

(function () {
    'use strict';

    /* ================= EARLY SETTLEMENT MODULE ================= */

    /**
     * Module-level references set during init.
     * These bridge the app.js IIFE scope to this module.
     */
    let _esAppState = null;
    let _esFormInputs = null;
    let _esFormatDate = null;

/**
 * Helper to get the active loan period (start date and maturity date).
 * @returns {{ startDate: Date, endDate: Date }|null}
 */
function getLoanPeriod() {
    if (!_esAppState || !_esAppState.schedule || !_esAppState.schedule.rows || _esAppState.schedule.rows.length === 0) {
        return null;
    }
    const schedule = _esAppState.schedule.rows;
    let startDate = null;

    // 1. Try reading start date from start-date-native or AppState.lastRes
    const startNative = document.getElementById('start-date-native');
    if (startNative && startNative.value) {
        startDate = parseISODate(startNative.value);
    } else if (_esAppState.lastRes && _esAppState.lastRes.startDate) {
        startDate = parseISODate(_esAppState.lastRes.startDate);
    }

    if (!startDate && schedule[0]?.rawDate) {
        const freq = _esAppState.lastRes?.freq || 1;
        // v2.9.17 (#23): addMonthsClamped, not raw setMonth — a 31 Mar
        // first installment minus 1 month is 28 Feb, not 3 Mar.
        startDate = addMonthsClamped(new Date(schedule[0].rawDate), -freq);
    }

    const firstInstallmentDate = schedule[0]?.rawDate || null;
    const endDate = schedule[schedule.length - 1].rawDate;

    return { startDate, firstInstallmentDate, endDate };
}



/**
 * Configure settlement date input min/max constraints and default values based on loan period.
 * Under banking regulations, early settlement is prohibited before the first installment maturity (M1).
 */
function syncEarlySettlementConstraints() {
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    if (!settlementDateNative) return;

    const period = getLoanPeriod();
    if (!period || !period.firstInstallmentDate) return;

    // Banking regulation constraint: Earliest permitted settlement date is first installment maturity
    const minISO = formatISODate(period.firstInstallmentDate);
    // Early settlement must occur before final installment maturity
    const maxSettlementDate = new Date(period.endDate.getFullYear(), period.endDate.getMonth(), period.endDate.getDate() - 1);
    const validMax = maxSettlementDate >= period.firstInstallmentDate ? maxSettlementDate : period.firstInstallmentDate;
    const endISO = formatISODate(validMax);

    settlementDateNative.min = minISO;
    settlementDateNative.max = endISO;
    settlementDateNative.dataset.minErrorKey = 'errorSettlementPreM1Prohibited';
    settlementDateNative.dataset.maxErrorKey = 'errorSettlementDateOutOfRange';

    const curVal = settlementDateNative.value;
    if (!curVal || curVal < minISO || curVal > endISO) {
        const today = new Date();
        const todayISO = formatISODate(today);
        let defaultDate = today;
        if (todayISO < minISO || todayISO > endISO) {
            defaultDate = period.firstInstallmentDate;
        }

        settlementDateNative.value = formatISODate(defaultDate);
        if (settlementDateDisplay && typeof _esFormatDate === 'function') {
            settlementDateDisplay.value = _esFormatDate(defaultDate);
            settlementDateDisplay.dataset.iso = settlementDateNative.value;
            settlementDateDisplay.classList.remove('text-red-500');
        }
    }
}

/**
 * Initialize early settlement mode: wire toggle, date picker, fee input,
 * and calc button. Must be called once from app.js setupEventListeners.
 *
 * @param {Object} appState - AppState from app.js
 * @param {Object} formInputs - formInputs from app.js
 * @param {Function} animateToggleBounce - bounce animation helper
 * @param {Function} formatDateFn - formatDate helper from app.js
 */
function initEarlySettlement(appState, formInputs, animateToggleBounce, formatDateFn) {
    _esAppState = appState;
    _esFormInputs = formInputs;
    _esFormatDate = formatDateFn;

    const earlySettlementToggle = document.getElementById('early-settlement-toggle');
    const earlySettlementSection = document.getElementById('early-settlement-section');
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementFeeInput = document.getElementById('early-settlement-fee');
    const settlementDatePickerBtn = document.getElementById('settlement-date-picker-btn');

    // --- Toggle expand/collapse ---
    if (earlySettlementToggle && earlySettlementSection) {
        earlySettlementToggle.addEventListener('change', (e) => {
            haptic('medium');
            animateToggleBounce(e.target);

            if (e.target.checked) {
                earlySettlementSection.classList.remove('max-h-0', 'opacity-0');
                earlySettlementSection.style.maxHeight = '800px';
                earlySettlementSection.classList.add('opacity-100');

                // Reset error state
                const esError = document.getElementById('error-early-settlement');
                if (esError) esError.classList.add('hidden');

                // Sync loan period constraints and default date
                syncEarlySettlementConstraints();
            } else {
                earlySettlementSection.classList.add('max-h-0', 'opacity-0');
                earlySettlementSection.style.maxHeight = '0';
                earlySettlementSection.classList.remove('opacity-100');
            }
        });
    }

    // --- Initialize settlement date input ---
    if (settlementDateDisplay && settlementDateNative) {
        syncEarlySettlementConstraints();

        initDateInput(settlementDateDisplay, settlementDateNative);

        // Date picker button
        if (settlementDatePickerBtn) {
            settlementDatePickerBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                haptic('light');
                const period = getLoanPeriod();
                const options = { launcher: settlementDatePickerBtn };
                if (period) {
                    // v2.9.17 (#22): the earliest settlement is the first
                    // installment (M1), not the loan start — the picker
                    // must not offer dates the calculator then rejects
                    // as pre-M1.
                    options.minDate = period.firstInstallmentDate;
                    const maxSettlementDate = new Date(period.endDate.getFullYear(), period.endDate.getMonth(), period.endDate.getDate() - 1);
                    options.maxDate = maxSettlementDate >= period.startDate ? maxSettlementDate : period.endDate;
                }
                openDatePickerFor(settlementDateDisplay, settlementDateNative, _esAppState?.lang || 'en', options);
            });
        }

        // Calculate Button
        const esCalcBtn = document.getElementById('early-settlement-calc-btn');
        if (esCalcBtn) {
            esCalcBtn.addEventListener('click', () => {
                haptic('light');
                if (earlySettlementToggle?.checked) updateEarlySettlement(true);
            });
        }

        // Section Reset Button
        const esResetBtn = document.getElementById('early-settlement-reset-btn');
        if (esResetBtn) {
            esResetBtn.addEventListener('click', () => {
                haptic('medium');
                resetEarlySettlement(true);
                if (_esAppState) {
                    showToast(t(_esAppState.lang, 'toastSectionReset'));
                }
            });
        }
    }

    // --- Settlement fee input handler - with max 100% validation ---
    if (settlementFeeInput) {
        settlementFeeInput.addEventListener('input', () => {
            validateRateInput(settlementFeeInput);
            const val = parseFloat(settlementFeeInput.value);
            if (!isNaN(val) && (val > 100 || val < 0)) settlementFeeInput.parentElement.classList.add('error-state');
            else settlementFeeInput.parentElement.classList.remove('error-state');
        });
        settlementFeeInput.addEventListener('blur', () => {
            formatRateInputBlur(settlementFeeInput);
        });
    }
}

/**
 * Core early settlement calculation and UI update.
 * Called on calc button press.
 *
 * @param {boolean} showError - Whether to show error messages
 */
function updateEarlySettlement(showError = false) {
    const resultsPanel = document.getElementById('settlement-results');
    const settlementDateNative = document.getElementById('settlement-date-native');
    const settlementFeeInput = document.getElementById('early-settlement-fee');

    const errorEl = document.getElementById('error-early-settlement');

    if (!resultsPanel) return;

    if (showError && errorEl) errorEl.classList.add('hidden'); // Reset error state

    // 1. Check if we have a valid main loan calculation (schedule exists)
    if (!_esAppState.schedule || !_esAppState.schedule.rows || _esAppState.schedule.rows.length === 0) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            // Show specific 'Loan not calculated' error
            errorEl.textContent = t(_esAppState.lang, 'errorLoanNotCalculated');
            errorEl.classList.remove('hidden');
        }
        return;
    }

    // 2. Check if local inputs are valid
    // Fees must be filled (can be 0, but not empty)
    const feeVal = settlementFeeInput?.value.trim();
    if (!settlementDateNative?.value || feeVal === '' || feeVal === undefined) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            // Show standard 'Check inputs' error
            errorEl.textContent = t(_esAppState.lang, 'errorCheckInputs');
            errorEl.classList.remove('hidden');
        }
        return;
    }

    if (errorEl) errorEl.classList.add('hidden');

    const settlementDate = parseISODate(settlementDateNative.value);
    if (!settlementDate) return;

    // 3. Validate settlement date: strictly on or after first installment (M1) and before maturity
    const period = getLoanPeriod();
    if (period) {
        const sNum = dateNum(settlementDate);
        const m1Num = period.firstInstallmentDate ? dateNum(period.firstInstallmentDate) : dateNum(period.startDate);
        const endNum = dateNum(period.endDate);

        if (sNum < m1Num) {
            setPanelVisible(resultsPanel, false);
            if (errorEl && showError) {
                errorEl.textContent = t(_esAppState.lang, 'errorSettlementPreM1Prohibited');
                errorEl.classList.remove('hidden');
            }
            return;
        }

        if (sNum >= endNum) {
            setPanelVisible(resultsPanel, false);
            if (errorEl && showError) {
                errorEl.textContent = t(_esAppState.lang, 'errorSettlementDateOutOfRange');
                errorEl.classList.remove('hidden');
            }
            return;
        }
    }

    // Get fee percentage
    const feePercentage = parseFloat((settlementFeeInput?.value || '0').replace(/,/g, '')) || 0;

    // Get annual rate
    const annualRate = parseFloat((_esFormInputs.rate?.value || '0').replace(/,/g, '')) || 0;

    // Get stamp rate
    const stampRateInput = document.getElementById('stamp-rate');
    const stampRate = parseFloat((stampRateInput?.value || '0').replace(/,/g, '')) || 0;

    // Calculate


    // v2.9.19 (F2): pass the frequency explicitly (lastRes carries it).
    const freq = (_esAppState && _esAppState.lastRes && _esAppState.lastRes.freq) || 1;
    const result = calculateEarlySettlement(_esAppState.schedule.rows, settlementDate, feePercentage, annualRate, stampRate, period ? period.startDate : null, freq);

    if (!result.valid) {
        setPanelVisible(resultsPanel, false);
        if (errorEl && showError) {
            const errKey = result.error === 'pre_m1_prohibited' ? 'errorSettlementPreM1Prohibited'
                : result.error === 'invalid_fee' ? 'errorSettlementFeeInvalid'
                : 'errorSettlementDateOutOfRange';
            errorEl.textContent = t(_esAppState.lang, errKey);
            errorEl.classList.remove('hidden');
        }
        return;
    }

    // Update UI - animate in
    setPanelVisible(resultsPanel, true);

    // Last paid installment
    const lastPaidEl = document.getElementById('settlement-last-paid');
    if (lastPaidEl) {
        if (result.lastPaidDate) {
            lastPaidEl.textContent = `#${result.lastPaidInstallment} (${_esFormatDate(result.lastPaidDate)})`;
        } else {
            lastPaidEl.textContent = '-';
        }
    }

    // Principal balance
    const principalEl = document.getElementById('settlement-principal');
    if (principalEl) {
        principalEl.textContent = fmt(result.principalBalance);
    }

    // Fee
    const feeEl = document.getElementById('settlement-fee');
    if (feeEl) {
        feeEl.textContent = fmt(result.fee);
    }

    // Accrued interest with days
    const daysEl = document.getElementById('settlement-days');
    if (daysEl) {
        daysEl.textContent = `(${result.daysElapsed} ${t(_esAppState.lang, 'days')})`;
    }

    const interestEl = document.getElementById('settlement-interest');
    if (interestEl) {
        interestEl.textContent = fmt(result.accruedInterest);
    }

    // Settlement before stamp = principal + fee + accrued interest
    const beforeStamp = result.principalBalance + result.fee + result.accruedInterest;
    const beforeStampEl = document.getElementById('settlement-before-stamp');
    if (beforeStampEl) {
        beforeStampEl.textContent = fmt(beforeStamp);
    }


    // Stamp on settlement amount row
    const stampOnTotalEl = document.getElementById('settlement-stamp-on-total');
    const stampOnTotalRow = document.getElementById('settlement-stamp-total-row');
    if (stampOnTotalEl && stampOnTotalRow) {
        if (result.settlementStamp > 0) {
            stampOnTotalEl.textContent = fmt(result.settlementStamp);
            stampOnTotalRow.classList.remove('hidden');
        } else {
            stampOnTotalRow.classList.add('hidden');
        }
    }

    // Total (with stamp)
    const totalEl = document.getElementById('settlement-total');
    if (totalEl) {
        totalEl.textContent = fmt(result.totalSettlement);
    }
}

/**
 * Show subsidiary error messages when main calculation fails.
 * Called from appCalculate() on error path.
 */

/**
 * Reset early settlement fields and UI to default state.
 * Called from resetApp in app.js or from the section reset button.
 *
 * @param {boolean} [keepExpanded=false] - If true, keeps the toggle open while clearing fields
 */
function resetEarlySettlement(keepExpanded = false) {
    const earlySettlementToggle = document.getElementById('early-settlement-toggle');
    if (!keepExpanded && earlySettlementToggle && earlySettlementToggle.checked) {
        earlySettlementToggle.checked = false;
        earlySettlementToggle.dispatchEvent(new Event('change'));
    }

    const feeInput = document.getElementById('early-settlement-fee');
    if (feeInput) {
        feeInput.value = '';
        feeInput.parentElement?.classList.remove('error-state');
    }

    // Re-seed settlement date to today (or valid min/max range if loan schedule exists)
    const settlementDateDisplay = document.getElementById('settlement-date-display');
    const settlementDateNative = document.getElementById('settlement-date-native');
    if (settlementDateDisplay && settlementDateNative) {
        const today = new Date();
        settlementDateNative.value = formatISODate(today);
        settlementDateDisplay.value = typeof _esFormatDate === 'function' ? _esFormatDate(today) : formatDisplayDate(today);
        settlementDateDisplay.classList.remove('text-red-500');
        delete settlementDateDisplay.dataset.errorKey;
        settlementDateNative.removeAttribute('min');
        settlementDateNative.removeAttribute('max');
        syncEarlySettlementConstraints();
    }

    const resultsPanel = document.getElementById('settlement-results');
    if (resultsPanel) {
        setPanelVisible(resultsPanel, false);
    }

    const errorEl = document.getElementById('error-early-settlement');
    if (errorEl) errorEl.classList.add('hidden');

    ['settlement-last-paid', 'settlement-principal', 'settlement-fee',
        'settlement-interest', 'settlement-before-stamp', 'settlement-stamp-on-total',
        'settlement-total'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = '-';
        });
    const daysEl = document.getElementById('settlement-days');
    if (daysEl) daysEl.textContent = `(0 ${t(_esAppState?.lang || 'en', 'days')})`;
    const stampRow = document.getElementById('settlement-stamp-total-row');
    if (stampRow) stampRow.classList.add('hidden');
}

function getEarlySettlementState() {
    const toggle = document.getElementById('early-settlement-toggle');
    const feeInput = document.getElementById('early-settlement-fee');
    const dateNative = document.getElementById('settlement-date-native');
    return {
        enabled: !!(toggle && toggle.checked),
        fee: feeInput ? feeInput.value : '',
        dateISO: dateNative ? dateNative.value : ''
    };
}

function setEarlySettlementState(state) {
    if (!state) {
        resetEarlySettlement(false);
        return;
    }
    const toggle = document.getElementById('early-settlement-toggle');
    const feeInput = document.getElementById('early-settlement-fee');
    const dateNative = document.getElementById('settlement-date-native');
    const dateDisplay = document.getElementById('settlement-date-display');

    if (feeInput) feeInput.value = state.fee || '';
    if (state.dateISO && dateNative) {
        dateNative.value = state.dateISO;
        const parsed = parseISODate(state.dateISO);
        if (parsed && dateDisplay) {
            dateDisplay.value = typeof _esFormatDate === 'function' ? _esFormatDate(parsed) : state.dateISO;
            dateDisplay.classList.remove('text-red-500');
        }
    }

    if (toggle) {
        const shouldCheck = !!state.enabled;
        if (toggle.checked !== shouldCheck) {
            toggle.checked = shouldCheck;
            toggle.dispatchEvent(new Event('change'));
        }
    }
    if (state.enabled && (state.fee || state.dateISO)) {
        updateEarlySettlement(false);
    } else if (!state.enabled) {
    }
}

    // Public API exposure
    window.syncEarlySettlementConstraints = syncEarlySettlementConstraints;
    window.initEarlySettlement = initEarlySettlement;
    window.updateEarlySettlement = updateEarlySettlement;
    window.resetEarlySettlement = resetEarlySettlement;
    window.getEarlySettlementState = getEarlySettlementState;
    window.setEarlySettlementState = setEarlySettlementState;

    window.EarlySettlementManager = {
        init: initEarlySettlement,
        update: updateEarlySettlement,
        syncConstraints: syncEarlySettlementConstraints,
        reset: resetEarlySettlement,
        getState: getEarlySettlementState,
        setState: setEarlySettlementState
    };
})();
