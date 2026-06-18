// Registry of mini-games shown on the hub. Add a new entry here (and a route
// under app/<slug>/) to list another game.

export type Game = {
  slug: string;
  title: string;
  tagline: string;
  emoji: string;
  accent: string; // CSS color for the card's emoji tile
  ready: boolean;
};

export const GAMES: Game[] = [
  {
    slug: "zip",
    title: "Zip",
    tagline: "Connect the numbers, fill every square",
    emoji: "🔢",
    accent: "#f4b46b",
    ready: true,
  },
  {
    slug: "royals",
    title: "Royals",
    tagline: "One crown per row, column and color",
    emoji: "👑",
    accent: "#cdb4f0",
    ready: true,
  },
  {
    slug: "",
    title: "More to come",
    tagline: "New cozy puzzles are on the way",
    emoji: "✨",
    accent: "#cdb89a",
    ready: false,
  },
];

export function getGame(slug: string): Game | undefined {
  return GAMES.find((g) => g.slug === slug);
}
