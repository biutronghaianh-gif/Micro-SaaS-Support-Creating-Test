const LETTER = "([A-H])(?![\\p{L}\\p{N}])";
const NOUN = "(?:đáp án|phương án|câu|ý|điều)";

// "Cả A và B", "Both A and B", "A, B và C đều đúng", "Chỉ A đúng"
const BY_LETTER = [
  new RegExp(`^(?:(?:tất )?cả|chỉ|both|only|either|neither)\\s+(?:${NOUN}\\s+)?${LETTER}`, "iu"),
  new RegExp(`^(?:${NOUN}\\s+)?${LETTER}\\s*(?:,|và|hoặc|and|or|&)\\s*${LETTER}`, "iu"),
];

const BY_WORDS = [
  // "Tất cả các đáp án trên", "Cả ba ý trên đều sai", "Các câu trên đều đúng"
  new RegExp(
    `^(?:tất cả|cả|các|những|hai|ba)(?:\\s+(?:hai|ba|bốn|[234]|các|những))*\\s+${NOUN}(?:\\s+(?:trên|đều|đúng|sai|còn lại)(?!\\p{L})|[.\\s]*$)`,
    "iu",
  ),
  /^(?:tất cả|cả (?:hai|ba|bốn|[234]))\s+(?:(?:ở )?trên(?!\p{L})|đều (?:đúng|sai)(?!\p{L}))/iu,
  // "Không có đáp án nào đúng", "Không đáp án nào"
  new RegExp(
    `^không\\s+(?:có\\s+)?${NOUN}\\s+nào(?:\\s+(?:trên|đúng|sai|ở trên|trong)(?!\\p{L})|[.\\s]*$)`,
    "iu",
  ),
  /^(?:all|none|both|neither|any) (?:of )?(?:the )?(?:above|answers|options)\b/iu,
  /^(?:all|none|both|neither) of (?:these|them)(?: (?:are|is) (?:in)?correct)?[.\s]*$/iu,
];

// Đáp án nói về các đáp án khác thì phải đứng yên khi trộn.
export function isFixedOption(content: string): boolean {
  // Chữ cái phải viết hoa, để "Both a cat and a dog" không bị tính.
  const byLetter = BY_LETTER.some((pattern) => {
    const letters = pattern.exec(content)?.slice(1);
    return letters !== undefined && letters.every((l) => l === l.toUpperCase());
  });
  return byLetter || BY_WORDS.some((pattern) => pattern.test(content));
}
