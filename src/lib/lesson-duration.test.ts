import { describe, expect, it } from 'vitest';
import { LESSON_DURATIONS, scaleStageMinutes, stageSpecFor, stagesByType } from './lesson-plan';

describe('lesson duration chosen by the teacher', () => {
  it('keeps the original 45-minute schema unchanged', () => {
    expect(stageSpecFor('урок открытия нового знания', 45)?.minutes).toEqual([3, 5, 4, 2, 12, 7, 7, 5]);
  });
  it('makes every stage schema sum exactly to each selectable duration, with no empty stage', () => {
    for (const type of Object.keys(stagesByType)) for (const total of LESSON_DURATIONS) {
      const minutes = stageSpecFor(type, total)!.minutes;
      expect(minutes.reduce((s, m) => s + m, 0)).toBe(total);
      expect(Math.min(...minutes)).toBeGreaterThanOrEqual(1);
    }
  });
  it('scales proportionally', () => {
    expect(scaleStageMinutes([3, 5, 30, 4, 3], 90)).toEqual([6, 10, 60, 8, 6]);
  });
});
