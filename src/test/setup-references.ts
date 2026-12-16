import { loadLessons } from '@/lib/lesson-data';

// Tests read the thematic plans synchronously, as the app does after a reference has loaded.
await Promise.all([loadLessons('Математика', '6 класс'), loadLessons('Алгебра', '7 класс'), loadLessons('Алгебра', '8 класс'), loadLessons('Алгебра', '9 класс')]);
