import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import {
  blastForCombo,
  addWordFallReviewItem,
  analyzeTyping,
  answerOptionsForWord,
  answerTextForWord,
  bestTypingAnswer,
  comboMultiplier,
  destroyedForLevel,
  fallDurationForLevel,
  isWordFallInputEditable,
  levelForDestroyed,
  maximumActiveWords,
  pointsForWord,
  promptTextForWord,
  shotImpulseForLevel,
  selectWordTarget,
  wordFallResult,
} from "./engine";

describe("word fall engine", () => {
  test("only reports a clean completion as correct", () => {
    expect(wordFallResult(false)).toBe("CORRECT");
    expect(wordFallResult(true)).toBe("INCORRECT");
  });

  test("targets a farther word when its answer matches the typed prefix", () => {
    const candidates = [
      { id: "near", answer: "apple", distance: 100 },
      { id: "far", answer: "banana", distance: 200 },
    ];
    expect(selectWordTarget(candidates, "b")).toBe("far");
  });

  test("uses proximity only to break ties between matching answers", () => {
    const candidates = [
      { id: "far", answer: "apricot", distance: 200 },
      { id: "near", answer: "apple", distance: 100 },
    ];
    expect(selectWordTarget(candidates, "a")).toBe("near");
  });

  test("keeps the keyboard input active between falling words", () => {
    expect(isWordFallInputEditable("running")).toBe(true);
    expect(isWordFallInputEditable("ready")).toBe(false);
    expect(isWordFallInputEditable("paused")).toBe(false);
    expect(isWordFallInputEditable("gameover")).toBe(false);
  });

  test("lays out the whole play field above the keyboard", () => {
    const screenSource = readFileSync(
      new URL("./word-fall-screen.tsx", import.meta.url),
      "utf8",
    );
    expect(screenSource).toContain("<KeyboardAvoidingView");
    // Android too: edge to edge, the window does not resize for the keyboard.
    expect(screenSource).toContain('behavior="padding"');
    expect(screenSource).toContain(
      "keyboardVerticalOffset={keyboardVerticalOffset}",
    );
  });

  test("waits for the native sheet to dismiss before focusing on iOS", () => {
    const screenSource = readFileSync(
      new URL("./word-fall-screen.tsx", import.meta.url),
      "utf8",
    );
    const resetGame = screenSource.slice(
      screenSource.indexOf("const resetGame"),
      screenSource.indexOf("const pauseGame"),
    );

    expect(resetGame).not.toContain("focusInput();");
    expect(screenSource).toContain("onDismiss={fromSheet(resumeGame)}");
  });

  test("keeps the player and typing feedback clear of the keyboard edge", () => {
    const screenSource = readFileSync(
      new URL("./word-fall-screen.tsx", import.meta.url),
      "utf8",
    );
    const insets = screenSource.match(
      /const PLAYER_BOTTOM = Platform\.OS === "android" \? (\d+) : (\d+);/,
    );

    // The mistyped letters under the ship take about 24pt.
    expect(Number(insets?.[1])).toBeGreaterThanOrEqual(40);
    expect(Number(insets?.[2])).toBeGreaterThanOrEqual(120);
  });

  test("switches the prompt and typed answer with the answer language", () => {
    const word = {
      id: "korea",
      term: "한국",
      meanings: ["South Korea"],
    };

    expect(promptTextForWord(word, "ID")).toBe("한국");
    expect(answerTextForWord(word, "ID")).toBe("South Korea");
    expect(promptTextForWord(word, "KR")).toBe("South Korea");
    expect(answerTextForWord(word, "KR")).toBe("한국");
    expect(
      selectWordTarget(
        [{ id: word.id, answer: answerTextForWord(word, "KR"), distance: 1 }],
        "한",
      ),
    ).toBe(word.id);
  });

  test("leaves notes in brackets and punctuation out of what is typed", () => {
    const word = {
      id: "deopda",
      term: "(날씨가) 덥다?",
      meanings: ["Panas (Cuaca)", "Sdr / Sdr.i"],
    };
    expect(answerOptionsForWord(word, "ID")).toEqual([
      "Panas",
      "Panas Cuaca",
      "Sdr",
      "Sdri",
    ]);
    expect(answerOptionsForWord(word, "KR")).toEqual(["덥다", "날씨가 덥다"]);
    expect(answerTextForWord(word, "ID")).toBe("Panas");
  });

  test("accepts any meaning and follows the one being typed", () => {
    const word = { id: "bae", term: "배", meanings: ["perut", "kapal"] };
    const options = answerOptionsForWord(word, "ID");

    expect(promptTextForWord(word, "KR")).toBe("perut · kapal");
    expect(answerTextForWord(word, "ID")).toBe("perut");
    expect(answerOptionsForWord(word, "KR")).toEqual(["배"]);
    expect(bestTypingAnswer(options, "", "perut")).toBe("perut");
    expect(bestTypingAnswer(options, "ka", "perut")).toBe("kapal");
    expect(bestTypingAnswer(options, "x", "kapal")).toBe("kapal");
    expect(
      selectWordTarget(
        options.map((answer) => ({ id: word.id, answer, distance: 1 })),
        "kap",
      ),
    ).toBe(word.id);
    expect(pointsForWord("kapal", 1, 1)).toBe(50);
  });

  test("tracks the correct prefix and blocks progress after a mistake", () => {
    expect(analyzeTyping("school", "schx", 3)).toEqual({
      correctCharacters: 3,
      gainedCharacters: 0,
      completed: false,
      mistake: true,
      composing: false,
    });
    expect(analyzeTyping("school", "scho", 3).gainedCharacters).toBe(1);
  });

  test("accepts an in-progress Korean syllable without treating it as wrong", () => {
    expect(analyzeTyping("한국", "ㅎ", 0).composing).toBe(true);
    expect(analyzeTyping("한국", "하", 0).composing).toBe(true);
    expect(analyzeTyping("한국", "한", 0).gainedCharacters).toBe(1);
  });

  test("auto-completes only an exact word", () => {
    expect(analyzeTyping("한국", "한국", 1).completed).toBe(true);
    expect(analyzeTyping("한국", "한국어", 1).completed).toBe(false);
  });

  test("treats visually identical vocabulary formatting as the same answer", () => {
    const formattedTerm = "ice\u200B\u00A0cream";
    const result = analyzeTyping(formattedTerm, "ice cream", 3);
    expect(result.mistake).toBe(false);
    expect(result.completed).toBe(true);
  });

  test("scales pressure by level with bounded active words", () => {
    expect(levelForDestroyed(0)).toBe(1);
    expect(levelForDestroyed(6)).toBe(2);
    expect(maximumActiveWords(1)).toBe(1);
    expect(maximumActiveWords(99)).toBe(5);
    expect(fallDurationForLevel(1, 0.5)).toBe(30_000);
    expect(fallDurationForLevel(20, 0)).toBeLessThan(
      fallDurationForLevel(1, 0),
    );
  });

  test("a plain shot pushes, a Force shot throws", () => {
    const plain = shotImpulseForLevel(1, false);

    expect(plain).toBeGreaterThan(0);
    expect(shotImpulseForLevel(30, false)).toBeGreaterThan(plain);
    expect(shotImpulseForLevel(99, false)).toBe(shotImpulseForLevel(50, false));
    expect(shotImpulseForLevel(1, true)).toBeGreaterThanOrEqual(
      shotImpulseForLevel(99, false) * 2,
    );
  });

  test("a streak makes the blast bigger, up to a limit", () => {
    const first = blastForCombo(1);
    const streak = blastForCombo(6);

    expect(streak.radius).toBeGreaterThan(first.radius);
    expect(streak.strength).toBeGreaterThan(first.strength);
    expect(blastForCombo(99).radius).toBe(blastForCombo(50).radius);
    expect(first.big).toBe(false);
    expect(blastForCombo(5).big).toBe(true);
    expect(blastForCombo(1, true).big).toBe(true);
  });

  test("grows the combo multiplier gradually and caps it", () => {
    const word = { id: "school", term: "학교", meanings: ["school"] };

    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(4)).toBeCloseTo(1.3);
    expect(comboMultiplier(99)).toBe(3);
    expect(pointsForWord("school", 1, 4)).toBe(78);
    expect(pointsForWord("학교", 1, 4)).toBe(26);
  });

  test("deduplicates recap vocabulary while preserving review reasons", () => {
    const word = { id: "school", term: "학교", meanings: ["school"] };
    const mistyped = addWordFallReviewItem([], word, "mistyped");
    const repeated = addWordFallReviewItem(mistyped, word, "mistyped");
    const missed = addWordFallReviewItem(repeated, word, "missed");

    expect(repeated).toBe(mistyped);
    expect(missed).toEqual([{ word, reasons: ["mistyped", "missed"] }]);
  });

  test("keeps the reveal button near the player for thumb reach", () => {
    const screenSource = readFileSync(
      new URL("./word-fall-screen.tsx", import.meta.url),
      "utf8",
    );
    expect(screenSource).toContain("styles.revealButton");
    expect(screenSource).toContain("bottom: PLAYER_BOTTOM");
  });

  test("starts each level with the matching destroyed count", () => {
    expect(destroyedForLevel(1)).toBe(0);
    expect(destroyedForLevel(4)).toBe(18);
    for (const level of [1, 2, 5, 10]) {
      expect(levelForDestroyed(destroyedForLevel(level))).toBe(level);
    }
  });
});
