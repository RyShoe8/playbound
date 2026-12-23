import * as icons from "@/components/icons";

/** The site's illustrated icons, by the names guide content uses. */
const GUIDE_ICONS = {
  alert: icons.TriangleAlert,
  book: icons.BookOpen,
  bag: icons.ShoppingBag,
  cart: icons.ShoppingCart,
  check: icons.CheckCircle,
  coins: icons.Coins,
  controllers: icons.Joystick,
  download: icons.Download,
  events: icons.CalendarDays,
  external: icons.ExternalLink,
  flag: icons.Flag,
  friends: icons.Users,
  games: icons.Gamepad2,
  globe: icons.Globe,
  keyboard: icons.Keyboard,
  library: icons.Library,
  link: icons.Link2,
  mods: icons.Puzzle,
  box: icons.Package,
  multiplayer: icons.Swords,
  plus: icons.Plus,
  refresh: icons.RefreshCw,
  servers: icons.Server,
  smartphone: icons.Smartphone,
  wrench: icons.Wrench,
  x: icons.X,
};
export type GuideIconName = keyof typeof GUIDE_ICONS;

export function GuideIcon({ name }: { name: GuideIconName }) {
  const Icon = GUIDE_ICONS[name];
  return <Icon className="ic" />;
}
