import type { DailyTopic } from "./types";

export const WORDS: readonly string[] = [
  "傘",
  "最終列車",
  "留守番電話",
  "卒業アルバム",
  "深夜バス",
  "鍵",
  "写真",
  "手紙",
  "駅",
  "雨上がり",
  "踏切",
  "合鍵",
  "定期券",
  "自販機",
  "公衆電話",
  "古書店",
  "屋上",
  "郵便受け",
  "時計台",
  "映画館",
  "観覧車",
  "図書館",
  "待ち合わせ場所",
  "改札口",
  "コインランドリー",
  "喫茶店",
  "階段",
  "非常口",
  "蛍光灯",
  "始発電車",
  "定期船",
  "海岸線",
  "灯台",
  "桟橋",
  "歩道橋",
  "トンネル",
  "商店街",
  "路地裏",
  "空き地",
  "ベンチ",
  "滑り台",
  "体育館",
  "音楽室",
  "黒板",
  "上履き",
  "ランドセル",
  "通知表",
  "出席簿",
  "図書カード",
  "しおり",
  "万年筆",
  "日記帳",
  "切符",
  "航空券",
  "スーツケース",
  "地図",
  "コンパス",
  "双眼鏡",
  "カメラ",
  "カセットテープ",
  "レコード",
  "ラジオ",
  "目覚まし時計",
  "懐中電灯",
  "マッチ箱",
  "ライター",
  "灰皿",
  "マグカップ",
  "やかん",
  "冷蔵庫",
  "玄関ドア",
  "窓ガラス",
  "カーテン",
  "鏡",
  "指輪",
  "腕時計",
  "メガネ",
  "マフラー",
  "手袋",
  "革靴",
  "スニーカー",
  "制服",
  "コート",
  "ポケット",
  "財布",
  "小銭",
  "レシート",
  "領収書",
  "招待状",
  "履歴書",
  "遺言書",
  "処方箋",
  "花束",
  "線香花火",
  "打ち上げ花火",
  "雪だるま",
] as const;

export const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function getDailyTopic(now: Date = new Date()): DailyTopic {
  const jstMs = now.getTime() + JST_OFFSET_MS;
  const elapsedDays = Math.floor(jstMs / DAY_MS);
  const jstDate = new Date(jstMs);

  const year = jstDate.getUTCFullYear();
  const month = String(jstDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jstDate.getUTCDate()).padStart(2, "0");

  const dateKey = `${year}-${month}-${day}`;
  const displayDate = `${year}.${month}.${day}`;

  const totalWords = WORDS.length;
  const wordIndex = ((elapsedDays % totalWords) + totalWords) % totalWords;
  const word = WORDS[wordIndex];

  return {
    dateKey,
    displayDate,
    elapsedDays,
    wordIndex,
    word,
    totalWords,
  };
}
