export type CalculatorOperator = '+' | '-' | '×' | '÷';

const OPERATOR_REGEX = /^[+\-*/]$/;

/**
 * Evaluates a simple arithmetic expression built with +, -, ×, ÷, *, / safely without eval().
 */
export function evaluateCalculatorExpression(expression: string): number | null {
  const normalized = expression
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\s+/g, '');

  if (!normalized) {
    return 0;
  }

  // Tokenize numbers and operators, supporting leading negative sign.
  const tokens: string[] = [];
  let current = '';

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      current += ch;
      continue;
    }

    if (OPERATOR_REGEX.test(ch)) {
      if (ch === '-' && current === '' && (tokens.length === 0 || OPERATOR_REGEX.test(tokens[tokens.length - 1]))) {
        current = '-';
        continue;
      }
      if (current === '' || current === '-' || current === '.') {
        return null;
      }
      tokens.push(current, ch);
      current = '';
      continue;
    }

    return null;
  }

  if (current !== '' && current !== '-' && current !== '.') {
    tokens.push(current);
  } else if (tokens.length > 0 && OPERATOR_REGEX.test(tokens[tokens.length - 1])) {
    // Allow trailing operator during live typing by evaluating up to the previous number.
    tokens.pop();
  } else if (current === '-' || current === '.') {
    return null;
  }

  if (tokens.length === 0) {
    return 0;
  }

  // First pass: * and /
  const pass1: Array<number | string> = [];
  let idx = 0;
  while (idx < tokens.length) {
    const token = tokens[idx];
    if (token === '*' || token === '/') {
      const left = pass1.pop();
      const rightRaw = tokens[idx + 1];
      const right = Number(rightRaw);
      if (typeof left !== 'number' || !Number.isFinite(right)) {
        return null;
      }
      if (token === '/') {
        if (right === 0) {
          return null;
        }
        pass1.push(left / right);
      } else {
        pass1.push(left * right);
      }
      idx += 2;
      continue;
    }

    const num = Number(token);
    if (OPERATOR_REGEX.test(token)) {
      pass1.push(token);
    } else {
      if (!Number.isFinite(num)) {
        return null;
      }
      pass1.push(num);
    }
    idx += 1;
  }

  // Second pass: + and -
  let result = pass1[0];
  if (typeof result !== 'number') {
    return null;
  }

  for (let i = 1; i < pass1.length; i += 2) {
    const op = pass1[i];
    const rhs = pass1[i + 1];
    if (typeof rhs !== 'number') {
      return null;
    }
    if (op === '+') {
      result += rhs;
    } else if (op === '-') {
      result -= rhs;
    } else {
      return null;
    }
  }

  if (!Number.isFinite(result)) {
    return null;
  }

  return Math.round(result * 1_000_000) / 1_000_000;
}
