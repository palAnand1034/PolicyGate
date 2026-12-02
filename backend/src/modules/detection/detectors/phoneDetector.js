import { makeFinding } from '../finding.js';

const INTERNATIONAL_PHONE = /(^|[^A-Za-z0-9])((?:\+\s?|\b00\s?)\d(?:[\d\s().-]{6,28}\d))(?!\d)/g;
const INDIAN_FORMATTED_PHONE = /(^|[^A-Za-z0-9])((?:0[ -]?)?([6-9]\d{4})([ -])(\d{5}))(?!\d)/g;
const INDIAN_TRUNK_PHONE = /(^|[^A-Za-z0-9])(0[6-9]\d{9})(?!\d)/g;
const INDIAN_BARE_PHONE = /(^|[^A-Za-z0-9])([6-9]\d{9})(?!\d)/g;
const COUNTRY_CODES = new Set([
  '1', '7', '20', '27', '30', '31', '32', '33', '34', '36', '39', '40', '41', '43', '44', '45', '46', '47', '48', '49',
  '51', '52', '53', '54', '55', '56', '57', '58', '60', '61', '62', '63', '64', '65', '66', '81', '82', '84', '86',
  '90', '91', '92', '93', '94', '95', '98', '211', '212', '213', '216', '218', '351', '352', '353', '354', '358', '380', '420', '852', '853', '886', '971', '972'
]);

function isSupportedInternationalNumber(candidate) {
  const digits = candidate.replace(/\D/g, '');
  const prefixLength = candidate.trimStart().startsWith('00') ? 2 : 0;
  const internationalDigits = digits.slice(prefixLength);
  if (digits.length < 10 || digits.length > 15 || internationalDigits.startsWith('0')) return false;
  const countryCode = [...COUNTRY_CODES].sort((a, b) => b.length - a.length)
    .find((code) => internationalDigits.startsWith(code));
  if (!countryCode) return false;
  const nationalNumberLength = internationalDigits.length - countryCode.length;
  return nationalNumberLength >= 7 && nationalNumberLength <= 12;
}

function hasExcludedNumericContext(text, start) {
  const preceding = text.slice(Math.max(0, start - 48), start);
  return /\b(?:invoice|account|order|reference|tracking|transaction|serial|customer)\s*(?:id|number|no\.?)?\s*[:#=-]?\s*$/i.test(preceding);
}

function hasPhoneContext(text, start) {
  const preceding = text.slice(Math.max(0, start - 48), start);
  if (hasExcludedNumericContext(text, start)) return false;
  return /(?:\b(?:phone|mobile|cell|telephone|tel|contact|call|whatsapp)\b.{0,28}|\breach me at)\s*(?:is|at)?\s*[:#=-]?\s*$/i.test(preceding);
}

/** Detect common international formats and Indian mobile formats conservatively. */
export function detectPhones(text) {
  const findings = [];

  INTERNATIONAL_PHONE.lastIndex = 0;
  for (const match of text.matchAll(INTERNATIONAL_PHONE)) {
    const candidate = match[2].trimEnd();
    if (!isSupportedInternationalNumber(candidate)) continue;
    const start = match.index + match[1].length;
    const end = start + candidate.length;
    findings.push(makeFinding(text, 'PHONE', start, end, 'phone', 0.97));
  }

  INDIAN_FORMATTED_PHONE.lastIndex = 0;
  for (const match of text.matchAll(INDIAN_FORMATTED_PHONE)) {
    const candidate = match[2];
    const start = match.index + match[1].length;
    if (hasExcludedNumericContext(text, start)) continue;
    findings.push(makeFinding(text, 'PHONE', start, start + candidate.length, 'phone', 0.94));
  }

  INDIAN_TRUNK_PHONE.lastIndex = 0;
  for (const match of text.matchAll(INDIAN_TRUNK_PHONE)) {
    const candidate = match[2];
    const start = match.index + match[1].length;
    if (hasExcludedNumericContext(text, start)) continue;
    findings.push(makeFinding(text, 'PHONE', start, start + candidate.length, 'phone', 0.92));
  }

  INDIAN_BARE_PHONE.lastIndex = 0;
  for (const match of text.matchAll(INDIAN_BARE_PHONE)) {
    const digits = match[2];
    const start = match.index + match[1].length;
    if (!hasPhoneContext(text, start)) continue;
    findings.push(makeFinding(text, 'PHONE', start, start + digits.length, 'phone', 0.84));
  }

  return findings;
}
