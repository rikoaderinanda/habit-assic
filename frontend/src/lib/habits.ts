/** Personal habits: the icon and colour catalogs and the quick-start templates. */
import {
  Apple,
  BedDouble,
  Bike,
  BookOpen,
  Brain,
  Coins,
  Droplets,
  Dumbbell,
  Footprints,
  HandHeart,
  Heart,
  Leaf,
  Moon,
  PenLine,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

import type { HabitInput } from "./types";

/** Icon keys stored on the server (lower-case words): unknown keys fall back to a star. */
export const HABIT_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  sun: { icon: Sun, label: "Matahari" },
  sunrise: { icon: Sunrise, label: "Fajar" },
  moon: { icon: Moon, label: "Bulan" },
  book: { icon: BookOpen, label: "Buku" },
  sparkles: { icon: Sparkles, label: "Dzikir" },
  "hand-heart": { icon: HandHeart, label: "Sedekah" },
  heart: { icon: Heart, label: "Hati" },
  coins: { icon: Coins, label: "Koin" },
  fasting: { icon: UtensilsCrossed, label: "Puasa" },
  water: { icon: Droplets, label: "Air" },
  apple: { icon: Apple, label: "Makan sehat" },
  dumbbell: { icon: Dumbbell, label: "Olahraga" },
  walk: { icon: Footprints, label: "Jalan" },
  bike: { icon: Bike, label: "Sepeda" },
  sleep: { icon: BedDouble, label: "Tidur" },
  brain: { icon: Brain, label: "Belajar" },
  pen: { icon: PenLine, label: "Menulis" },
  leaf: { icon: Leaf, label: "Alam" },
  "no-phone": { icon: Smartphone, label: "Gawai" },
  star: { icon: Star, label: "Bintang" },
};

export const habitIcon = (key: string | null | undefined): LucideIcon =>
  (key && HABIT_ICONS[key]?.icon) || Star;

/**
 * Colour keys (same list as the server). Mid-lightness hues that read on light and dark surfaces alike;
 * the tile background is mixed with the current surface, so every theme stays in tune.
 */
export const HABIT_COLORS: Record<string, { value: string; label: string }> = {
  emerald: { value: "oklch(0.62 0.14 160)", label: "Hijau" },
  teal: { value: "oklch(0.62 0.11 195)", label: "Toska" },
  sky: { value: "oklch(0.63 0.13 240)", label: "Biru" },
  indigo: { value: "oklch(0.58 0.16 275)", label: "Nila" },
  violet: { value: "oklch(0.6 0.17 305)", label: "Ungu" },
  rose: { value: "oklch(0.62 0.18 15)", label: "Merah muda" },
  orange: { value: "oklch(0.68 0.16 50)", label: "Oranye" },
  amber: { value: "oklch(0.74 0.15 80)", label: "Kuning" },
};

export const habitColor = (key: string | null | undefined): string =>
  (key && HABIT_COLORS[key]?.value) || HABIT_COLORS.emerald.value;

/** Quick start: tap a template, adjust if needed, save. */
export const HABIT_TEMPLATES: Array<Omit<HabitInput, "description">> = [
  { name: "Shalat Dhuha", icon: "sun", color: "amber", scheduleDays: [] },
  { name: "Tahajud", icon: "moon", color: "indigo", scheduleDays: [] },
  { name: "Dzikir pagi & petang", icon: "sparkles", color: "teal", scheduleDays: [] },
  { name: "Al-Mulk sebelum tidur", icon: "book", color: "violet", scheduleDays: [] },
  { name: "Puasa Senin-Kamis", icon: "fasting", color: "orange", scheduleDays: [1, 4] },
  { name: "Sedekah Subuh", icon: "hand-heart", color: "rose", scheduleDays: [] },
  { name: "Olahraga", icon: "dumbbell", color: "sky", scheduleDays: [] },
  { name: "Baca buku", icon: "brain", color: "emerald", scheduleDays: [] },
];

export const EMPTY_HABIT: HabitInput = {
  name: "",
  description: "",
  icon: "star",
  color: "emerald",
  scheduleDays: [],
};

/** A short buzz on phones that support it (a tick feels like a tick). */
export function haptic(pattern: number | number[] = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported / not allowed: silently skip
  }
}
