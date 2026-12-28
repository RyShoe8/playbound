/**
 * Every icon on the site, in the same illustrated style as the menu.
 *
 * Use these instead of an icon package, an emoji or a hand-written <svg>, so
 * one look holds everywhere. Things that already have a menu icon reuse it.
 * New artwork goes in art.ts and its launcher copy, launcher/renderer/iconArt.js.
 */
import type { ComponentType, SVGProps } from "react";
import { NAV_ICONS, type NavIconName } from "@/components/shell/navIcons";
import * as art from "./art";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children" | "dangerouslySetInnerHTML" | "strokeWidth"> & {
  size?: number | string;
};
export type IconType = ComponentType<IconProps>;

export const INK_GROUP =
  '<g stroke="#101b32" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';

function draw(viewBox: string, markup: string, { size = 24, ...props }: IconProps) {
  const named = props["aria-label"] || props["aria-labelledby"] || props.role;
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      aria-hidden={named ? undefined : true}
      focusable="false"
      {...props}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

function icon(name: string, body: string): IconType {
  const markup = `${INK_GROUP}${body}</g>`;
  const Icon = (props: IconProps) => draw("0 0 32 32", markup, props);
  Icon.displayName = name;
  return Icon;
}

/** The same artwork the menu uses for this thing. */
function menuIcon(name: NavIconName): IconType {
  const Icon = (props: IconProps) => draw("0 0 256 256", NAV_ICONS[name], props);
  Icon.displayName = name;
  return Icon;
}

export const Users = /*#__PURE__*/ menuIcon("friends");
export const UsersRound = /*#__PURE__*/ menuIcon("friends");
export const Gamepad2 = /*#__PURE__*/ menuIcon("games");
export const Gamepad = /*#__PURE__*/ menuIcon("games");
export const Server = /*#__PURE__*/ menuIcon("servers");
export const Layers = /*#__PURE__*/ menuIcon("editions");
export const Layers3 = /*#__PURE__*/ menuIcon("editions");
export const Puzzle = /*#__PURE__*/ menuIcon("mods");
export const Blocks = /*#__PURE__*/ menuIcon("mods");
export const Swords = /*#__PURE__*/ menuIcon("multiplayer");
export const CalendarDays = /*#__PURE__*/ menuIcon("events");
export const Library = /*#__PURE__*/ menuIcon("library");
export const LibraryBig = /*#__PURE__*/ menuIcon("library");
export const Tag = /*#__PURE__*/ menuIcon("deals");
export const Tags = /*#__PURE__*/ menuIcon("deals");
export const BadgePercent = /*#__PURE__*/ menuIcon("deals");
export const Joystick = /*#__PURE__*/ menuIcon("controllers");
export const MessagesSquare = /*#__PURE__*/ menuIcon("feedback");
export const MessageCircle = /*#__PURE__*/ menuIcon("feedback");
export const Code2 = /*#__PURE__*/ menuIcon("developer");
export const FolderHeart = /*#__PURE__*/ menuIcon("collections");
export const FolderOpen = /*#__PURE__*/ menuIcon("collections");
export const BadgeCheck = /*#__PURE__*/ menuIcon("owned");
export const HardDriveDownload = /*#__PURE__*/ menuIcon("installed");
export const MonitorSmartphone = /*#__PURE__*/ menuIcon("devices");
export const Cog = /*#__PURE__*/ menuIcon("settings");
export const Settings2 = /*#__PURE__*/ menuIcon("settings");
export const Star = /*#__PURE__*/ menuIcon("favorites");

export const Plus = /*#__PURE__*/ icon("plus", art.plus);
export const Maximize = /*#__PURE__*/ icon("maximize", art.maximize);
export const Minimize = /*#__PURE__*/ icon("minimize", art.minimize);
export const Minus = /*#__PURE__*/ icon("minus", art.minus);
export const X = /*#__PURE__*/ icon("x", art.x);
export const Check = /*#__PURE__*/ icon("check", art.check);
export const ChevronDown = /*#__PURE__*/ icon("chevronDown", art.chevronDown);
export const ChevronUp = /*#__PURE__*/ icon("chevronUp", art.chevronUp);
export const ChevronLeft = /*#__PURE__*/ icon("chevronLeft", art.chevronLeft);
export const ChevronRight = /*#__PURE__*/ icon("chevronRight", art.chevronRight);
export const ArrowLeft = /*#__PURE__*/ icon("arrowLeft", art.arrowLeft);
export const ArrowRight = /*#__PURE__*/ icon("arrowRight", art.arrowRight);
export const ArrowUp = /*#__PURE__*/ icon("arrowUp", art.arrowUp);
export const ArrowDown = /*#__PURE__*/ icon("arrowDown", art.arrowDown);
export const ArrowUpRight = /*#__PURE__*/ icon("arrowUpRight", art.arrowUpRight);
export const ArrowDownRight = /*#__PURE__*/ icon("arrowDownRight", art.arrowDownRight);
export const ArrowUpDown = /*#__PURE__*/ icon("arrowUpDown", art.arrowUpDown);
export const ExternalLink = /*#__PURE__*/ icon("externalLink", art.externalLink);
export const Ellipsis = /*#__PURE__*/ icon("ellipsis", art.ellipsis);
export const Loader2 = /*#__PURE__*/ icon("loader", art.loader);
export const LoaderCircle = /*#__PURE__*/ icon("loader", art.loader);
export const Pause = /*#__PURE__*/ icon("pause", art.pause);
export const RatingStar = /*#__PURE__*/ icon("ratingStar", art.ratingStar);
export const Play = /*#__PURE__*/ icon("play", art.play);
export const PlayCircle = /*#__PURE__*/ icon("play", art.play);
export const Download = /*#__PURE__*/ icon("download", art.download);
export const Upload = /*#__PURE__*/ icon("upload", art.upload);
export const DownloadCloud = /*#__PURE__*/ icon("cloudDownload", art.cloudDownload);
export const Search = /*#__PURE__*/ icon("search", art.search);
export const Trash2 = /*#__PURE__*/ icon("trash", art.trash);
export const Copy = /*#__PURE__*/ icon("copy", art.copy);
export const Sparkles = /*#__PURE__*/ icon("sparkles", art.sparkles);
export const Shield = /*#__PURE__*/ icon("shield", art.shield);
export const ShieldCheck = /*#__PURE__*/ icon("shieldCheck", art.shieldCheck);
export const ShieldAlert = /*#__PURE__*/ icon("shieldAlert", art.shieldAlert);
export const CheckCircle = /*#__PURE__*/ icon("circleCheck", art.circleCheck);
export const CheckCircle2 = /*#__PURE__*/ icon("circleCheck", art.circleCheck);
export const XCircle = /*#__PURE__*/ icon("circleX", art.circleX);
export const AlertCircle = /*#__PURE__*/ icon("circleAlert", art.circleAlert);
export const CircleAlert = /*#__PURE__*/ icon("circleAlert", art.circleAlert);
export const AlertTriangle = /*#__PURE__*/ icon("triangleAlert", art.triangleAlert);
export const TriangleAlert = /*#__PURE__*/ icon("triangleAlert", art.triangleAlert);
export const Info = /*#__PURE__*/ icon("info", art.info);
export const HelpCircle = /*#__PURE__*/ icon("help", art.help);
export const Ban = /*#__PURE__*/ icon("ban", art.ban);
export const Gift = /*#__PURE__*/ icon("gift", art.gift);
export const Monitor = /*#__PURE__*/ icon("monitor", art.monitor);
export const MonitorPlay = /*#__PURE__*/ icon("monitorPlay", art.monitorPlay);
export const MonitorCheck = /*#__PURE__*/ icon("monitorCheck", art.monitorCheck);
export const Laptop = /*#__PURE__*/ icon("laptop", art.laptop);
export const Smartphone = /*#__PURE__*/ icon("smartphone", art.smartphone);
export const Radio = /*#__PURE__*/ icon("radio", art.radio);
export const Wifi = /*#__PURE__*/ icon("wifi", art.wifi);
export const Activity = /*#__PURE__*/ icon("activity", art.activity);
export const Network = /*#__PURE__*/ icon("network", art.network);
export const Globe = /*#__PURE__*/ icon("globe", art.globe);
export const Globe2 = /*#__PURE__*/ icon("globe", art.globe);
export const Cloud = /*#__PURE__*/ icon("cloud", art.cloud);
export const LogIn = /*#__PURE__*/ icon("logIn", art.logIn);
export const LogOut = /*#__PURE__*/ icon("logOut", art.logOut);
export const Zap = /*#__PURE__*/ icon("zap", art.zap);
export const BookOpen = /*#__PURE__*/ icon("book", art.book);
export const Mail = /*#__PURE__*/ icon("mail", art.mail);
export const Inbox = /*#__PURE__*/ icon("inbox", art.inbox);
export const Sliders = /*#__PURE__*/ icon("sliders", art.sliders);
export const SlidersHorizontal = /*#__PURE__*/ icon("sliders", art.sliders);
export const Bug = /*#__PURE__*/ icon("bug", art.bug);
export const Clock = /*#__PURE__*/ icon("clock", art.clock);
export const Clock3 = /*#__PURE__*/ icon("clock", art.clock);
export const History = /*#__PURE__*/ icon("history", art.history);
export const Wrench = /*#__PURE__*/ icon("wrench", art.wrench);
export const Newspaper = /*#__PURE__*/ icon("newspaper", art.newspaper);
export const User = /*#__PURE__*/ icon("user", art.user);
export const UserRound = /*#__PURE__*/ icon("user", art.user);
export const UserPlus = /*#__PURE__*/ icon("userPlus", art.userPlus);
export const UserMinus = /*#__PURE__*/ icon("userMinus", art.userMinus);
export const Crown = /*#__PURE__*/ icon("crown", art.crown);
export const Cpu = /*#__PURE__*/ icon("cpu", art.cpu);
export const Send = /*#__PURE__*/ icon("send", art.send);
export const Trophy = /*#__PURE__*/ icon("trophy", art.trophy);
export const Award = /*#__PURE__*/ icon("award", art.award);
export const Medal = /*#__PURE__*/ icon("medal", art.medal);
export const Camera = /*#__PURE__*/ icon("camera", art.camera);
export const Medal1 = /*#__PURE__*/ icon("medal1", art.medal1);
export const Medal2 = /*#__PURE__*/ icon("medal2", art.medal2);
export const Medal3 = /*#__PURE__*/ icon("medal3", art.medal3);
export const Image = /*#__PURE__*/ icon("image", art.image);
export const Images = /*#__PURE__*/ icon("images", art.images);
export const Film = /*#__PURE__*/ icon("film", art.film);
export const Clapperboard = /*#__PURE__*/ icon("clapperboard", art.clapperboard);
export const Building2 = /*#__PURE__*/ icon("building", art.building);
export const Terminal = /*#__PURE__*/ icon("terminal", art.terminal);
export const KeyRound = /*#__PURE__*/ icon("key", art.key);
export const HardDrive = /*#__PURE__*/ icon("hardDrive", art.hardDrive);
export const Database = /*#__PURE__*/ icon("database", art.database);
export const Megaphone = /*#__PURE__*/ icon("megaphone", art.megaphone);
export const ShoppingCart = /*#__PURE__*/ icon("cart", art.cart);
export const ShoppingBag = /*#__PURE__*/ icon("bag", art.bag);
export const Store = /*#__PURE__*/ icon("store", art.store);
export const Share2 = /*#__PURE__*/ icon("share", art.share);
export const Flag = /*#__PURE__*/ icon("flag", art.flag);
export const Eye = /*#__PURE__*/ icon("eye", art.eye);
export const EyeOff = /*#__PURE__*/ icon("eyeOff", art.eyeOff);
export const Lock = /*#__PURE__*/ icon("lock", art.lock);
export const LockKeyhole = /*#__PURE__*/ icon("lock", art.lock);
export const Pencil = /*#__PURE__*/ icon("pencil", art.pencil);
export const Edit3 = /*#__PURE__*/ icon("pencil", art.pencil);
export const PenLine = /*#__PURE__*/ icon("pencil", art.pencil);
export const Scale = /*#__PURE__*/ icon("scale", art.scale);
export const Flame = /*#__PURE__*/ icon("flame", art.flame);
export const Rocket = /*#__PURE__*/ icon("rocket", art.rocket);
export const Lightbulb = /*#__PURE__*/ icon("lightbulb", art.lightbulb);
export const Volume2 = /*#__PURE__*/ icon("volume", art.volume);
export const VolumeX = /*#__PURE__*/ icon("volumeOff", art.volumeOff);
export const Folder = /*#__PURE__*/ icon("folder", art.folder);
export const FolderPlus = /*#__PURE__*/ icon("folderPlus", art.folderPlus);
export const FolderSearch = /*#__PURE__*/ icon("folderSearch", art.folderSearch);
export const Archive = /*#__PURE__*/ icon("archive", art.archive);
export const Compass = /*#__PURE__*/ icon("compass", art.compass);
export const Bot = /*#__PURE__*/ icon("bot", art.bot);
export const FileText = /*#__PURE__*/ icon("file", art.file);
export const ScrollText = /*#__PURE__*/ icon("scroll", art.scroll);
export const Save = /*#__PURE__*/ icon("save", art.save);
export const Phone = /*#__PURE__*/ icon("phone", art.phone);
export const PartyPopper = /*#__PURE__*/ icon("party", art.party);
export const ListChecks = /*#__PURE__*/ icon("listChecks", art.listChecks);
export const ListOrdered = /*#__PURE__*/ icon("list", art.list);
export const MapPin = /*#__PURE__*/ icon("mapPin", art.mapPin);
export const MapPinned = /*#__PURE__*/ icon("map", art.map);
export const Map = /*#__PURE__*/ icon("map", art.map);
export const Music = /*#__PURE__*/ icon("music", art.music);
export const Headphones = /*#__PURE__*/ icon("headphones", art.headphones);
export const Bomb = /*#__PURE__*/ icon("bomb", art.bomb);
export const Crosshair = /*#__PURE__*/ icon("crosshair", art.crosshair);
export const Target = /*#__PURE__*/ icon("target", art.target);
export const Factory = /*#__PURE__*/ icon("factory", art.factory);
export const Landmark = /*#__PURE__*/ icon("landmark", art.landmark);
export const Mountain = /*#__PURE__*/ icon("mountain", art.mountain);
export const Orbit = /*#__PURE__*/ icon("orbit", art.orbit);
export const Pill = /*#__PURE__*/ icon("pill", art.pill);
export const Radar = /*#__PURE__*/ icon("radar", art.radar);
export const Skull = /*#__PURE__*/ icon("skull", art.skull);
export const Snowflake = /*#__PURE__*/ icon("snowflake", art.snowflake);
export const TrainFront = /*#__PURE__*/ icon("train", art.train);
export const Truck = /*#__PURE__*/ icon("truck", art.truck);
export const Columns2 = /*#__PURE__*/ icon("columns", art.columns);
export const Handshake = /*#__PURE__*/ icon("handshake", art.handshake);
export const Heart = /*#__PURE__*/ icon("heart", art.heart);
export const Shapes = /*#__PURE__*/ icon("shapes", art.shapes);
export const Sofa = /*#__PURE__*/ icon("sofa", art.sofa);
export const Coins = /*#__PURE__*/ icon("coins", art.coins);
export const LayoutGrid = /*#__PURE__*/ icon("grid", art.grid);
export const LayoutDashboard = /*#__PURE__*/ icon("grid", art.grid);
export const Link2 = /*#__PURE__*/ icon("link", art.link);
export const Package = /*#__PURE__*/ icon("box", art.box);
export const Infinity = /*#__PURE__*/ icon("infinity", art.infinity);
export const BarChart3 = /*#__PURE__*/ icon("barChart", art.barChart);
export const Mouse = /*#__PURE__*/ icon("mouse", art.mouse);
export const Plug = /*#__PURE__*/ icon("plug", art.plug);
export const Bell = /*#__PURE__*/ icon("bell", art.bell);
export const Pin = /*#__PURE__*/ icon("pin", art.pin);
export const GitPullRequest = /*#__PURE__*/ icon("gitPullRequest", art.gitPullRequest);
export const Keyboard = /*#__PURE__*/ icon("keyboard", art.keyboard);
export const MousePointer2 = /*#__PURE__*/ icon("pointer", art.pointer);
export const QrCode = /*#__PURE__*/ icon("qr", art.qr);
export const Languages = /*#__PURE__*/ icon("languages", art.languages);
export const RefreshCw = /*#__PURE__*/ icon("refresh", art.refresh);
export const RotateCw = /*#__PURE__*/ icon("refresh", art.refresh);
export const Repeat2 = /*#__PURE__*/ icon("repeat", art.repeat);
export const Shuffle = /*#__PURE__*/ icon("shuffle", art.shuffle);

export const PerkServer = /*#__PURE__*/ icon("PerkServer", art.perkServer);
export const PerkPad = /*#__PURE__*/ icon("PerkPad", art.perkPad);
export const PerkCloud = /*#__PURE__*/ icon("PerkCloud", art.perkCloud);
export const PerkPulse = /*#__PURE__*/ icon("PerkPulse", art.perkPulse);
export const PerkMac = /*#__PURE__*/ icon("PerkMac", art.perkMac);
