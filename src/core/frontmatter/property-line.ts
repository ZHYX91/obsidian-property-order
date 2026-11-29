import {
  parseDoubleQuotedScalar,
  parseScalarValue,
  trimEndYamlSeparationWhitespace,
} from "./scalar";

export interface PropertyLine {
  key: string;
  keyText: string;
  restText: string;
}

export function parseTopLevelPropertyLine(line: string): PropertyLine | null {
  if (line.length === 0 || /^[ \t&*!|>%]|^[-?:](?:[ \t]|$)/.test(line)) {
    return null;
  }

  const separatorIndex = findPropertySeparator(line);

  if (separatorIndex <= 0) {
    return null;
  }

  const keyText = line.slice(0, separatorIndex);
  const key = parsePropertyKey(trimEndYamlSeparationWhitespace(keyText));

  if (key == null) {
    return null;
  }

  return {
    key,
    keyText,
    restText: line.slice(separatorIndex + 1),
  };
}

function findPropertySeparator(line: string): number {
  if (line.startsWith("'") || line.startsWith("\"")) {
    return findQuotedKeySeparator(line, line[0]);
  }

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === ":" && isBlockValueSeparator(line, index)) {
      return index;
    }
  }

  return -1;
}

function isBlockValueSeparator(line: string, index: number): boolean {
  return index + 1 === line.length || line[index + 1] === " " || line[index + 1] === "\t";
}

function parsePropertyKey(rawKey: string): string | null {
  if (rawKey.length === 0) {
    return null;
  }

  if (rawKey.startsWith("'")) {
    return rawKey.endsWith("'") && rawKey.length >= 2 ? parseScalarValue(rawKey) : null;
  }

  if (rawKey.startsWith("\"")) {
    if (!rawKey.endsWith("\"") || rawKey.length < 2) {
      return null;
    }

    return parseDoubleQuotedScalar(rawKey);
  }

  if (/^[[\]{}]/.test(rawKey) || /(^|[ \t])#/.test(rawKey)) {
    return null;
  }

  return rawKey;
}

function findQuotedKeySeparator(line: string, quote: string): number {
  for (let index = 1; index < line.length; index += 1) {
    if (line[index] !== quote) {
      continue;
    }

    if (quote === "'" && line[index + 1] === "'") {
      index += 1;
      continue;
    }

    if (quote === "\"" && isEscaped(line, index)) {
      continue;
    }

    let separatorIndex = index + 1;

    while (line[separatorIndex] === " " || line[separatorIndex] === "\t") {
      separatorIndex += 1;
    }

    return line[separatorIndex] === ":" && isBlockValueSeparator(line, separatorIndex) ? separatorIndex : -1;
  }

  return -1;
}

function isEscaped(value: string, index: number): boolean {
  let escaping = false;

  for (let cursor = index - 1; cursor >= 0 && value[cursor] === "\\"; cursor -= 1) {
    escaping = !escaping;
  }

  return escaping;
}
