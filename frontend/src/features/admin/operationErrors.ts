import { ApiError } from '@/api';

export interface FormFeedback {
  message: string;
  isConflict: boolean;
}

export interface PanelNotice {
  message: string;
  tone: 'success' | 'danger' | 'warning';
}

export function classifyOperationError(
  error: unknown,
  fallback: string,
): FormFeedback {
  if (error instanceof ApiError) {
    if (error.status === 409) {
      return {
        message: `Conflicto operativo: ${error.message}`,
        isConflict: true,
      };
    }
    if (error.status === 422) {
      return {
        message: `Datos inválidos: ${error.message}`,
        isConflict: false,
      };
    }
    return { message: error.message, isConflict: false };
  }
  return {
    message: error instanceof Error ? error.message : fallback,
    isConflict: false,
  };
}
