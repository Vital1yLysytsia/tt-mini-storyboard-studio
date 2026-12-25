// Числа із завдання. Одні й ті самі для відповіді AI, правок Ані та підказок в інтерфейсі.
export const MIN_DURATION = 2;
export const MAX_DURATION = 6;
export const WORDS_PER_SECOND = 2.5;
export const MAX_PARALLEL = 3;
export const MIN_GENERATION_SECONDS = 5;
export const MAX_GENERATION_SECONDS = 20;

export const countWords = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/** Скільки цілих слів встигнуть сказати за шот. */
export const maxWords = (duration: number): number => Math.floor(duration * WORDS_PER_SECOND);

export const lineFits = (text: string, duration: number): boolean => countWords(text) <= maxWords(duration);
