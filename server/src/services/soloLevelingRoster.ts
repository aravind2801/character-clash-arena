/**
 * Curated Solo Leveling roster: only A-Rank hunters and higher-power
 * characters (S-Rank hunters, National Level hunters, shadows, bosses and
 * other high-tier combatants). Low-rank hunters, ordinary civilians and
 * sequel-only minor characters are intentionally excluded.
 *
 * Each entry maps the AniList character id returned by discovery to a clear,
 * official webtoon/anime portrait from the Solo Leveling Wiki. Pinning the
 * exact image file prevents confusing screenshots, silhouettes or wrong
 * characters from appearing on the cards.
 */
export interface SoloLevelingRosterEntry {
  /** AniList character id in the form returned by discovery (`anilist-<id>`). */
  anilistId: string;
  /** Solo Leveling Wiki page used as the character reference. */
  page: string;
  /** Canonical, recognisable display name. */
  name: string;
  /** Pinned image filename on solo-leveling.fandom.com. */
  image: string;
  /** Rank / power tier shown in documentation. */
  rank: string;
}

export const SOLO_LEVELING_ROSTER_ENTRIES: ReadonlyArray<SoloLevelingRosterEntry> =
  [
    {
      anilistId: "anilist-129928",
      page: "Sung Jinwoo",
      name: "Sung Jin-Woo",
      image: "Jinwoo4.jpg",
      rank: "S-Rank / Shadow Monarch",
    },
    {
      anilistId: "anilist-138789",
      page: "Cha Hae-In",
      name: "Cha Hae-In",
      image: "Cha Hae-In.png",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-136077",
      page: "Baek Yoonho",
      name: "Baek Yoonho",
      image: "Baek11.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-136819",
      page: "Woo Jinchul",
      name: "Woo Jinchul",
      image: "Jinchul23.jpg",
      rank: "A-Rank",
    },
    {
      anilistId: "anilist-138794",
      page: "Choi Jong-In",
      name: "Choi Jong-In",
      image: "Choi20.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-138792",
      page: "Go Gunhee",
      name: "Go Gunhee",
      image: "Gunhee1.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-148789",
      page: "Min Byung-Gyu",
      name: "Min Byung-Gyu",
      image: "병규1.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-323043",
      page: "Lee Eunseok",
      name: "Lee Eunseok",
      image: "Eunseok Anime.png",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-136075",
      page: "Hwang Dongsoo",
      name: "Hwang Dongsoo",
      image: "Dongsoo Ragnarok.png",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-184954",
      page: "Baruka",
      name: "Baruka",
      image: "Baruka2.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-145722",
      page: "Igris",
      name: "Igris",
      image: "Igris22.jpeg",
      rank: "Shadow General",
    },
    {
      anilistId: "anilist-184956",
      page: "Iron",
      name: "Iron",
      image: "Iron 3.jpeg",
      rank: "Shadow Elite Knight",
    },
    {
      anilistId: "anilist-184545",
      page: "Tank",
      name: "Tank",
      image: "Tank4.jpg",
      rank: "Shadow",
    },
    {
      anilistId: "anilist-184957",
      page: "Tusk",
      name: "Tusk",
      image: "Tusk0.jpg",
      rank: "Shadow",
    },
    {
      anilistId: "anilist-138790",
      page: "Sung Il-Hwan",
      name: "Sung Il-Hwan",
      image: "Solo Leveling Anime Episode 15 Img 2.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-159849",
      page: "Beru",
      name: "Beru",
      image: "Beru0.jpg",
      rank: "Shadow General",
    },
    {
      anilistId: "anilist-164675",
      page: "Esil Radiru",
      name: "Esil Radiru",
      image: "Esil6.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-174040",
      page: "Atsushi Kumamoto",
      name: "Atsushi Kumamoto",
      image: "Kumamoto10.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-181154",
      page: "Goto Ryuji",
      name: "Goto Ryuji",
      image: "Goto5.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-184535",
      page: "Lee Minsung",
      name: "Lee Minsung",
      image: "Minsung1.jpg",
      rank: "A-Rank",
    },
    {
      anilistId: "anilist-184540",
      page: "Thomas Andre",
      name: "Thomas Andre",
      image: "Andre1.jpg",
      rank: "S-Rank / National Level",
    },
    {
      anilistId: "anilist-184541",
      page: "Son Kihoon",
      name: "Son Kihoon",
      image: "Son Kihoon (Ragnarok).jpeg",
      rank: "A-Rank",
    },
    {
      anilistId: "anilist-184546",
      page: "Kaisel",
      name: "Kaisel",
      image: "Kaisel1.jpg",
      rank: "Shadow",
    },
    {
      anilistId: "anilist-184555",
      page: "Ma Dongwook",
      name: "Ma Dongwook",
      image: "Ma.png",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-306512",
      page: "Lim Tae-Gyu",
      name: "Lim Tae-Gyu",
      image: "Lim12.jpg",
      rank: "S-Rank",
    },
    {
      anilistId: "anilist-306514",
      page: "Park Jongsoo",
      name: "Park Jongsoo",
      image: "Jongsoo1.jpg",
      rank: "A-Rank",
    },
    {
      anilistId: "anilist-306679",
      page: "Greed",
      name: "Greed",
      image: "Greed2.jpg",
      rank: "Shadow General",
    },
    {
      anilistId: "anilist-401147",
      page: "Baek Miho",
      name: "Baek Miho",
      image: "백미호1.png",
      rank: "A-Rank",
    },
    {
      anilistId: "anilist-210102",
      page: "Statue of God",
      name: "Statue of God",
      image: "신상1.jpg",
      rank: "Boss / S-Rank+",
    },
  ];
