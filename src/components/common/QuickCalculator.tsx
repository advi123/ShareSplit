import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Calculator, X, History, Delete, RotateCcw } from 'lucide-react';

type Operator = '+' | '−' | '×' | '÷';

interface CalcHistoryItem {
  id: string;
  expression: string;
  result: string;
  rawResult: string;
}

interface Props {
  /** Optional custom bottom/right offset class for the floating launcher button */
  buttonClassName?: string;
}

const MAX_DISPLAY_DIGITS = 14;
const HISTORY_STORAGE_KEY = 'sharesplit_quick_calc_history_v1';
const BOARD_STORAGE_KEY = 'sharesplit_quick_calc_board_v1';

interface SavedBoardState {
  tokens: string[];
  currentInput: string;
  expressionPreview: string;
  awaitingOperand: boolean;
  justEvaluated: boolean;
}

function loadSavedHistory(): CalcHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function loadSavedBoard(): SavedBoardState {
  try {
    const raw = localStorage.getItem(BOARD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.currentInput === 'string') {
        return {
          tokens: Array.isArray(parsed.tokens) ? parsed.tokens : [],
          currentInput: parsed.currentInput,
          expressionPreview: typeof parsed.expressionPreview === 'string' ? parsed.expressionPreview : '',
          awaitingOperand: !!parsed.awaitingOperand,
          justEvaluated: !!parsed.justEvaluated
        };
      }
    }
  } catch {
    // Ignore storage parse errors
  }
  return {
    tokens: [],
    currentInput: '0',
    expressionPreview: '',
    awaitingOperand: false,
    justEvaluated: false
  };
}

function cleanFloat(num: number): number {
  if (!Number.isFinite(num)) return num;
  return Number(num.toPrecision(12));
}

function formatNumberStr(raw: string): string {
  if (raw === 'Error') return 'Error';
  if (raw === '' || raw === '-') return raw || '0';

  const isNegative = raw.startsWith('-');
  const unsigned = isNegative ? raw.slice(1) : raw;
  const hasTrailingDot = unsigned.endsWith('.');
  const [intPart, decPart] = unsigned.split('.');

  const parsedInt = Number(intPart || '0');
  if (!Number.isFinite(parsedInt)) return 'Error';

  const formattedInt = parsedInt.toLocaleString('en-IN');
  const prefix = isNegative ? '-' : '';

  if (decPart !== undefined) {
    return `${prefix}${formattedInt}.${decPart}`;
  }
  return `${prefix}${formattedInt}${hasTrailingDot ? '.' : ''}`;
}

function applyBinaryOp(left: number, op: Operator, right: number): number | 'Error' {
  switch (op) {
    case '+':
      return cleanFloat(left + right);
    case '−':
      return cleanFloat(left - right);
    case '×':
      return cleanFloat(left * right);
    case '÷':
      if (right === 0) return 'Error';
      return cleanFloat(left / right);
  }
}

function evaluateTokens(tokens: string[]): number | 'Error' {
  if (tokens.length === 0) return 0;

  // First pass: × and ÷ (left to right)
  const highPrec: (number | Operator)[] = [];
  let i = 0;

  const firstNum = Number(tokens[0]);
  if (!Number.isFinite(firstNum)) return 'Error';
  highPrec.push(firstNum);
  i = 1;

  while (i < tokens.length) {
    const op = tokens[i] as Operator;
    const nextRaw = tokens[i + 1];
    if (nextRaw === undefined) break;
    const nextNum = Number(nextRaw);
    if (!Number.isFinite(nextNum)) return 'Error';

    if (op === '×' || op === '÷') {
      const prev = highPrec.pop() as number;
      const res = applyBinaryOp(prev, op, nextNum);
      if (res === 'Error') return 'Error';
      highPrec.push(res);
    } else {
      highPrec.push(op, nextNum);
    }
    i += 2;
  }

  // Second pass: + and − (left to right)
  let total = highPrec[0] as number;
  for (let j = 1; j < highPrec.length; j += 2) {
    const op = highPrec[j] as Operator;
    const rhs = highPrec[j + 1] as number;
    const res = applyBinaryOp(total, op, rhs);
    if (res === 'Error') return 'Error';
    total = res;
  }

  return cleanFloat(total);
}

export const QuickCalculator: React.FC<Props> = ({ buttonClassName }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  // Calculator state (hydrated from localStorage so closing/reopening preserves board & history)
  const initialBoardRef = useRef<SavedBoardState | null>(null);
  if (initialBoardRef.current === null) {
    initialBoardRef.current = loadSavedBoard();
  }

  const [tokens, setTokens] = useState<string[]>(initialBoardRef.current.tokens);
  const [currentInput, setCurrentInput] = useState<string>(initialBoardRef.current.currentInput);
  const [expressionPreview, setExpressionPreview] = useState<string>(initialBoardRef.current.expressionPreview);
  const [awaitingOperand, setAwaitingOperand] = useState<boolean>(initialBoardRef.current.awaitingOperand);
  const [justEvaluated, setJustEvaluated] = useState<boolean>(initialBoardRef.current.justEvaluated);
  const [history, setHistory] = useState<CalcHistoryItem[]>(() => loadSavedHistory());

  const drawerRef = useRef<HTMLDivElement>(null);
  const boardHistoryRef = useRef<HTMLDivElement>(null);

  // Persist history & board state until user explicitly clears them
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      const state: SavedBoardState = {
        tokens,
        currentInput,
        expressionPreview,
        awaitingOperand,
        justEvaluated
      };
      localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [tokens, currentInput, expressionPreview, awaitingOperand, justEvaluated]);

  // Keep latest calculation visible in the board's inline history scroll strip
  useEffect(() => {
    if (boardHistoryRef.current) {
      boardHistoryRef.current.scrollTop = boardHistoryRef.current.scrollHeight;
    }
  }, [history, isOpen, showHistory]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setShowHistory(false);
  }, []);

  const clearAll = useCallback(() => {
    setTokens([]);
    setCurrentInput('0');
    setExpressionPreview('');
    setAwaitingOperand(false);
    setJustEvaluated(false);
  }, []);

  const handleDigit = useCallback(
    (digit: string) => {
      if (currentInput === 'Error' || justEvaluated) {
        setTokens([]);
        setExpressionPreview('');
        setCurrentInput(digit);
        setAwaitingOperand(false);
        setJustEvaluated(false);
        return;
      }

      if (awaitingOperand) {
        setCurrentInput(digit);
        setAwaitingOperand(false);
        return;
      }

      if (currentInput === '0') {
        setCurrentInput(digit);
        return;
      }
      if (currentInput === '-0') {
        setCurrentInput(`-${digit}`);
        return;
      }
      if (currentInput.replace(/[-.]/g, '').length >= MAX_DISPLAY_DIGITS) return;

      setCurrentInput((prev) => prev + digit);
    },
    [awaitingOperand, currentInput, justEvaluated]
  );

  const handleDecimal = useCallback(() => {
    if (currentInput === 'Error' || justEvaluated) {
      setTokens([]);
      setExpressionPreview('');
      setCurrentInput('0.');
      setAwaitingOperand(false);
      setJustEvaluated(false);
      return;
    }
    if (awaitingOperand) {
      setCurrentInput('0.');
      setAwaitingOperand(false);
      return;
    }
    if (!currentInput.includes('.')) {
      setCurrentInput((prev) => `${prev}.`);
    }
  }, [awaitingOperand, currentInput, justEvaluated]);

  const handleBackspace = useCallback(() => {
    if (currentInput === 'Error' || justEvaluated) {
      clearAll();
      return;
    }

    if (awaitingOperand && tokens.length >= 2) {
      const prevTokens = [...tokens];
      prevTokens.pop();
      const lastOperand = prevTokens.pop() ?? '0';
      setTokens(prevTokens);
      setCurrentInput(lastOperand);
      setAwaitingOperand(false);
      return;
    }

    if (currentInput.length <= 1 || (currentInput.startsWith('-') && currentInput.length === 2)) {
      if (tokens.length >= 2) {
        const prevTokens = [...tokens];
        prevTokens.pop();
        const lastOperand = prevTokens.pop() ?? '0';
        setTokens(prevTokens);
        setCurrentInput(lastOperand);
        setAwaitingOperand(false);
      } else {
        setCurrentInput('0');
      }
      return;
    }

    setCurrentInput((prev) => prev.slice(0, -1));
  }, [awaitingOperand, clearAll, currentInput, justEvaluated, tokens]);

  const handleToggleSign = useCallback(() => {
    if (currentInput === 'Error') return;
    if (justEvaluated) {
      setTokens([]);
      setExpressionPreview('');
      setJustEvaluated(false);
    }
    setAwaitingOperand(false);
    if (currentInput === '0') return;
    setCurrentInput((prev) => (prev.startsWith('-') ? prev.slice(1) : `-${prev}`));
  }, [currentInput, justEvaluated]);

  const handlePercent = useCallback(() => {
    if (currentInput === 'Error') return;
    const val = Number(currentInput);
    if (!Number.isFinite(val)) return;

    // In A + B% or A − B%, compute B% of A (handy for tax/tip/split adjustments)
    let computed: number;
    if (tokens.length >= 2) {
      const lastOp = tokens[tokens.length - 1];
      const baseEval = evaluateTokens(tokens.slice(0, -1));
      if ((lastOp === '+' || lastOp === '−') && typeof baseEval === 'number') {
        computed = cleanFloat((baseEval * val) / 100);
      } else {
        computed = cleanFloat(val / 100);
      }
    } else {
      computed = cleanFloat(val / 100);
    }

    setCurrentInput(String(computed));
    setAwaitingOperand(false);
    setJustEvaluated(false);
  }, [currentInput, tokens]);

  const handleOperator = useCallback(
    (op: Operator) => {
      if (currentInput === 'Error') return;

      if (justEvaluated) {
        setTokens([currentInput, op]);
        setExpressionPreview('');
        setAwaitingOperand(true);
        setJustEvaluated(false);
        return;
      }

      if (awaitingOperand && tokens.length > 0) {
        setTokens((prev) => [...prev.slice(0, -1), op]);
        return;
      }

      const normalizedNum = String(Number(currentInput));
      setTokens((prev) => [...prev, normalizedNum, op]);
      setAwaitingOperand(true);
    },
    [awaitingOperand, currentInput, justEvaluated, tokens.length]
  );

  const handleEquals = useCallback(() => {
    if (currentInput === 'Error' || justEvaluated) return;

    if (tokens.length === 0) {
      setExpressionPreview(formatNumberStr(currentInput));
      setJustEvaluated(true);
      return;
    }

    const fullTokens = awaitingOperand
      ? [...tokens.slice(0, -1)]
      : [...tokens, String(Number(currentInput))];
    const exprText = fullTokens.join(' ');
    const result = evaluateTokens(fullTokens);

    if (result === 'Error') {
      setExpressionPreview(exprText);
      setCurrentInput('Error');
      setTokens([]);
      setAwaitingOperand(false);
      setJustEvaluated(true);
      return;
    }

    const rawResultStr = String(result);
    const formattedResult = formatNumberStr(rawResultStr);

    setExpressionPreview(exprText);
    setCurrentInput(rawResultStr);
    setTokens([]);
    setAwaitingOperand(false);
    setJustEvaluated(true);
    setHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        expression: exprText,
        result: formattedResult,
        rawResult: rawResultStr
      },
      ...prev.slice(0, 19)
    ]);
  }, [awaitingOperand, currentInput, justEvaluated, tokens]);

  // Keyboard shortcuts when drawer is open (Escape closes, digits/operators calculate)
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }

      // Skip number/operator capture if user is typing inside an unrelated input field
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') &&
        !drawerRef.current?.contains(target)
      ) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        handleDecimal();
      } else if (e.key === '+') {
        e.preventDefault();
        handleOperator('+');
      } else if (e.key === '-') {
        e.preventDefault();
        handleOperator('−');
      } else if (e.key === '*') {
        e.preventDefault();
        handleOperator('×');
      } else if (e.key === '/') {
        e.preventDefault();
        handleOperator('÷');
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete' || e.key.toLowerCase() === 'c') {
        e.preventDefault();
        clearAll();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    handleClose,
    handleDigit,
    handleDecimal,
    handleOperator,
    handlePercent,
    handleEquals,
    handleBackspace,
    clearAll
  ]);

  const topLineText = justEvaluated
    ? expressionPreview
    : tokens.length > 0
      ? awaitingOperand
        ? tokens.join(' ')
        : `${tokens.join(' ')} ${currentInput}`
      : '';

  const mainDisplayText = formatNumberStr(currentInput);

  const utilBtnClass =
    'h-9 sm:h-11 rounded-xl bg-emerald-50 hover:bg-emerald-100 active:scale-[0.97] text-emerald-700 dark:bg-emerald-950/45 dark:hover:bg-emerald-900/60 dark:text-emerald-400 transition-all flex items-center justify-center';
  const numBtnClass =
    'h-9 sm:h-11 rounded-xl bg-slate-100/85 hover:bg-slate-200/80 active:scale-[0.97] text-slate-900 dark:bg-slate-800/85 dark:hover:bg-slate-700/80 dark:text-slate-100 transition-all flex items-center justify-center';

  return (
    <>
      {/* Floating Launcher Button (matching My Tracker mint/emerald color combination) */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Open Quick Calculator"
        title="Quick Calculator"
        style={{
          transform: isOpen ? 'scale(0.6)' : 'scale(1)',
          opacity: isOpen ? 0 : 1,
          transition: isOpen
            ? 'transform 220ms ease-out, opacity 180ms ease-out, background-color 150ms ease, border-color 150ms ease, box-shadow 200ms ease'
            : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1) 100ms, opacity 240ms ease-out 100ms, background-color 150ms ease, border-color 150ms ease, box-shadow 200ms ease'
        }}
        className={
          buttonClassName ||
          `fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 group flex items-center justify-center w-12 h-12 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100/80 hover:border-emerald-300 dark:bg-emerald-950/75 dark:text-emerald-300 dark:border-emerald-800/70 dark:hover:bg-emerald-900/75 shadow-lg shadow-emerald-950/10 hover:shadow-xl hover:shadow-emerald-500/20 cursor-pointer ${
            isOpen ? 'pointer-events-none' : 'pointer-events-auto'
          }`
        }
      >
        <Calculator className="w-5 h-5 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 group-active:scale-95 transition-transform duration-150" />
      </button>

      {/* Subtle translucent overlay (keeps current page clearly visible behind) */}
      <div
        onClick={handleClose}
        aria-hidden={!isOpen}
        style={{
          opacity: isOpen ? 1 : 0,
          transition: isOpen ? 'opacity 280ms ease-out' : 'opacity 320ms ease-in-out'
        }}
        className={`fixed inset-0 z-50 bg-slate-950/15 dark:bg-slate-950/40 ${
          isOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      />

      {/* Compact Calculator Popover Expanding From / Collapsing Into Floating Button */}
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Quick Calculator"
        aria-hidden={!isOpen}
        style={{
          transformOrigin: 'calc(100% - 1.5rem) calc(100% - 1.5rem)',
          transform: isOpen ? 'translate3d(0, 0, 0) scale(1)' : 'translate3d(0, 10px, 0) scale(0.16)',
          opacity: isOpen ? 1 : 0,
          transition: isOpen
            ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out'
            : 'transform 340ms cubic-bezier(0.4, 0, 0.2, 1), opacity 260ms ease-in 60ms'
        }}
        className={`fixed bottom-20 right-3 w-[268px] max-w-[calc(100vw-1.5rem)] sm:bottom-6 sm:right-6 sm:w-[325px] max-h-[calc(100vh-6rem)] sm:max-h-[calc(100vh-3rem)] z-50 flex flex-col bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-2xl shadow-slate-950/20 overflow-hidden will-change-[transform,opacity] ${
          isOpen ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {/* Top Header Bar */}
        <div className="flex items-center justify-between px-3 pt-2.5 pb-1 sm:px-4 sm:pt-3.5 sm:pb-1.5 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Quick Calculator
            </h2>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              title="Calculation History"
              aria-label="Toggle calculation history"
              className={`p-1.5 rounded-lg transition-colors ${
                showHistory
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              title="Close Calculator (Esc)"
              aria-label="Close Quick Calculator"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-col px-2.5 pb-2.5 pt-1 gap-2 sm:px-3.5 sm:pb-3.5 sm:pt-1.5 sm:gap-2.5 overflow-y-auto">
          {/* History Panel (toggled from header clock icon) */}
          {showHistory ? (
            <div className="flex flex-col rounded-xl bg-slate-50 dark:bg-slate-850 border border-slate-200/80 dark:border-slate-800 p-2.5 sm:p-3 h-[256px] sm:h-[328px]">
              <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-200/70 dark:border-slate-800 shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Recent Calculations
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-400 dark:text-slate-500">
                  <History className="w-6 h-6 mb-1.5 opacity-60" />
                  <p className="text-xs font-medium">No calculations yet</p>
                </div>
              ) : (
                <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                  {history.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTokens([]);
                        setExpressionPreview(item.expression);
                        setCurrentInput(item.rawResult);
                        setAwaitingOperand(false);
                        setJustEvaluated(true);
                        setShowHistory(false);
                      }}
                      className="w-full text-right px-2.5 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50/70 dark:hover:bg-slate-800 border border-slate-200/60 dark:border-slate-800 transition-colors"
                    >
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.expression} =
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {item.result}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Calculator Display Card (shows persisted previous calculations on board + current entry) */}
              <div className="w-full rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 px-3 py-2 min-h-[68px] sm:px-3.5 sm:py-2.5 sm:min-h-[96px] flex flex-col justify-end select-none">
                {history.length > 0 && (
                  <div className="flex items-start justify-between gap-2 pb-1 mb-1 sm:pb-1.5 sm:mb-1.5 border-b border-slate-200/70 dark:border-slate-700/60">
                    <button
                      type="button"
                      onClick={() => setHistory([])}
                      title="Clear history"
                      className="text-[10px] font-semibold text-slate-400 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 transition-colors shrink-0 pt-0.5"
                    >
                      Clear
                    </button>
                    <div
                      ref={boardHistoryRef}
                      className="flex-1 max-h-[28px] sm:max-h-[42px] overflow-y-auto space-y-0.5 text-right pr-0.5"
                    >
                      {[...history].reverse().map((item) => (
                        <div
                          key={item.id}
                          className="text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500 tabular-nums leading-snug truncate"
                        >
                          {item.expression} = <span className="font-semibold text-slate-500 dark:text-slate-400">{item.result}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col items-end text-right">
                  <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 min-h-[16px] sm:min-h-[18px] break-all">
                    {topLineText}
                  </div>
                  <div
                    className={`mt-0.5 font-bold text-slate-900 dark:text-white tracking-tight tabular-nums break-all leading-tight ${
                      mainDisplayText.length > 13
                        ? 'text-lg sm:text-xl'
                        : mainDisplayText.length > 10
                          ? 'text-xl sm:text-2xl'
                          : 'text-xl sm:text-3xl'
                    }`}
                  >
                    {mainDisplayText}
                  </div>
                </div>
              </div>

              {/* 5x4 Compact Keypad matching the reference layout */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {/* Row 1: AC, Backspace, %, ÷ */}
                <button type="button" onClick={clearAll} className={`${utilBtnClass} font-bold text-sm sm:text-base`}>
                  AC
                </button>
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Backspace"
                  className={`${utilBtnClass} font-semibold text-base`}
                >
                  <Delete className="w-4.5 h-4.5" />
                </button>
                <button type="button" onClick={handlePercent} className={`${utilBtnClass} font-semibold text-base`}>
                  %
                </button>
                <button
                  type="button"
                  onClick={() => handleOperator('÷')}
                  className={`${utilBtnClass} font-semibold text-lg`}
                >
                  ÷
                </button>

                {/* Row 2: 7, 8, 9, × */}
                {(['7', '8', '9'] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleDigit(n)}
                    className={`${numBtnClass} font-semibold text-base sm:text-lg`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleOperator('×')}
                  className={`${utilBtnClass} font-semibold text-lg`}
                >
                  ×
                </button>

                {/* Row 3: 4, 5, 6, − */}
                {(['4', '5', '6'] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleDigit(n)}
                    className={`${numBtnClass} font-semibold text-base sm:text-lg`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleOperator('−')}
                  className={`${utilBtnClass} font-semibold text-lg`}
                >
                  −
                </button>

                {/* Row 4: 1, 2, 3, + */}
                {(['1', '2', '3'] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleDigit(n)}
                    className={`${numBtnClass} font-semibold text-base sm:text-lg`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleOperator('+')}
                  className={`${utilBtnClass} font-semibold text-lg`}
                >
                  +
                </button>

                {/* Row 5: ±, 0, ., = */}
                <button
                  type="button"
                  onClick={handleToggleSign}
                  className={`${numBtnClass} font-semibold text-base sm:text-lg`}
                >
                  ±
                </button>
                <button
                  type="button"
                  onClick={() => handleDigit('0')}
                  className={`${numBtnClass} font-semibold text-base sm:text-lg`}
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleDecimal}
                  className={`${numBtnClass} font-semibold text-lg`}
                >
                  .
                </button>
                <button
                  type="button"
                  onClick={handleEquals}
                  className="h-9 sm:h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.97] text-white font-semibold text-lg shadow-sm shadow-emerald-600/25 transition-all flex items-center justify-center"
                >
                  =
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
