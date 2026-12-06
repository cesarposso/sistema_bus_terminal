export interface SanitizeResult {
  value: string;
  warning: string | null;
}

export function sanitizeDigits(raw: string, maxLen?: number): SanitizeResult {
  const cleaned = raw.replace(/\D/g, '');
  const hasInvalid = cleaned.length !== raw.length;
  const value = maxLen ? cleaned.slice(0, maxLen) : cleaned;
  return {
    value,
    warning: hasInvalid
      ? 'No se permiten letras ni símbolos en este espacio; ingresa solo números.'
      : null,
  };
}

export function sanitizeLetters(raw: string): SanitizeResult {
  const cleaned = raw.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s'-]/g, '');
  const hasInvalid = cleaned.length !== raw.length;
  return {
    value: cleaned,
    warning: hasInvalid
      ? 'No se permiten números ni símbolos en este espacio; ingresa solo letras.'
      : null,
  };
}

export function sanitizePassport(raw: string, maxLen = 20): SanitizeResult {
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const hasInvalid = cleaned.length !== raw.length;
  return {
    value: cleaned.slice(0, maxLen),
    warning: hasInvalid
      ? 'Solo se permiten letras y números en este documento.'
      : null,
  };
}

export function sanitizeCardNumber(raw: string): SanitizeResult {
  const withoutSpaces = raw.replace(/\s/g, '');
  const digitsOnly = withoutSpaces.replace(/\D/g, '');
  const hasInvalid = digitsOnly.length !== withoutSpaces.length;
  const trimmed = digitsOnly.slice(0, 16);
  const formatted = trimmed.replace(/(.{4})/g, '$1 ').trim();
  return {
    value: formatted,
    warning: hasInvalid
      ? 'No se permiten letras ni símbolos en el número de tarjeta; usa solo números.'
      : null,
  };
}

export function sanitizeCardExpiry(raw: string): SanitizeResult {
  const withoutSlash = raw.replace(/\//g, '');
  const digitsOnly = withoutSlash.replace(/\D/g, '');
  const hasInvalid = digitsOnly.length !== withoutSlash.length;
  const trimmed = digitsOnly.slice(0, 4);
  const formatted =
    trimmed.length > 2 ? `${trimmed.slice(0, 2)}/${trimmed.slice(2)}` : trimmed;

  let warning: string | null = hasInvalid
    ? 'No se permiten letras ni símbolos en el vencimiento; usa formato MM/AA.'
    : null;

  if (!warning && trimmed.length >= 2) {
    const month = Number.parseInt(trimmed.slice(0, 2), 10);
    if (month < 1 || month > 12) {
      warning = 'El mes de vencimiento debe estar entre 01 y 12.';
    }
  }

  return { value: formatted, warning };
}

const EMAIL_DOMAIN_REGEX = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export const EMAIL_DOMAIN_PATTERN = '[^\\s@]+@[^\\s@]+\\.[A-Za-z]{2,}';

export function isValidEmail(email: string): boolean {
  return EMAIL_DOMAIN_REGEX.test(email.trim());
}

export function validateEmailOnBlur(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return null;
  return isValidEmail(trimmed)
    ? null
    : 'Ingresa un correo completo con dominio (ej. nombre@gmail.com).';
}

export function sanitizeEmail(raw: string): SanitizeResult {
  const cleaned = raw.replace(/\s/g, '');
  return {
    value: cleaned,
    warning:
      cleaned.length !== raw.length
        ? 'No se permiten espacios en el correo electrónico.'
        : null,
  };
}

export function validatePassword(password: string): string | null {
  if (!password.trim() || password.length < 8 || password.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra y un número.';
  }
  return null;
}
