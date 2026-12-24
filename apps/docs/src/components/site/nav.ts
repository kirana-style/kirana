/**
 * What the site header and footer link to. One list, so the mega-menu, the
 * mobile menu and the footer never disagree about where a page lives.
 */
import ArrowDataTransferHorizontalIcon from "@hugeicons/core-free-icons/ArrowDataTransferHorizontalIcon"
import BookOpen01Icon from "@hugeicons/core-free-icons/BookOpen01Icon"
import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon"
import CommandLineIcon from "@hugeicons/core-free-icons/CommandLineIcon"
import ComponentIcon from "@hugeicons/core-free-icons/ComponentIcon"
import FavouriteIcon from "@hugeicons/core-free-icons/FavouriteIcon"
import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon"
import GitCompareIcon from "@hugeicons/core-free-icons/GitCompareIcon"
import HandshakeIcon from "@hugeicons/core-free-icons/HandshakeIcon"
import Idea01Icon from "@hugeicons/core-free-icons/Idea01Icon"
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon"
import JusticeScale01Icon from "@hugeicons/core-free-icons/JusticeScale01Icon"
import Layers01Icon from "@hugeicons/core-free-icons/Layers01Icon"
import News01Icon from "@hugeicons/core-free-icons/News01Icon"
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon"
import PlayIcon from "@hugeicons/core-free-icons/PlayIcon"
import RoboticIcon from "@hugeicons/core-free-icons/RoboticIcon"
import Rocket01Icon from "@hugeicons/core-free-icons/Rocket01Icon"
import Route01Icon from "@hugeicons/core-free-icons/Route01Icon"
import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon"
import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon"
import UserGroupIcon from "@hugeicons/core-free-icons/UserGroupIcon"

import type { SceneId } from "@/brand/scenes"
import { PLAYGROUND } from "@/data/links"

type IconData = typeof SourceCodeIcon

export type NavLinkItem = {
  title: string
  description: string
  /** Absent for a product that is planned: the menu shows it, disabled, marked "Soon". */
  href?: string
  icon: IconData
  /** The scene the destination stands in: its glyph takes that scene's hue. */
  scene: SceneId
}

export type Featured = NavLinkItem & {
  href: string
  /** Which small illustration floats on the scene (`menu-art.tsx`). */
  art: "compile" | "migrate" | "start" | "why"
}

export type Menu = {
  title: string
  featured: readonly Featured[]
  columns: readonly { title?: string; links: readonly NavLinkItem[] }[]
}

/** The sponsor link: the heart beside the menus, and a row in the mobile menu. */
export const SPONSOR: NavLinkItem & { href: string } = {
  title: "Sponsor",
  description: "Keep Kirana independent",
  href: "/sponsors",
  icon: FavouriteIcon,
  scene: "golden-fields",
}

/**
 * The header's three menus. Each page is in one place: the case for Kirana and the tools around
 * the compiler under Product, everything you read while building under Docs, and the project
 * itself under Community.
 */
export const MENUS: readonly Menu[] = [
  {
    title: "Product",
    featured: [
      {
        title: "Why Kirana",
        description:
          "What a compiler changes about CSS-in-JS, and what it costs you.",
        href: "/why",
        icon: Idea01Icon,
        scene: "highlands",
        art: "why",
      },
      {
        title: "The compiler",
        description:
          "Typed styles in, one atomic stylesheet out. Nothing styles your page at runtime.",
        href: "/compiler",
        icon: SourceCodeIcon,
        scene: "crater-lake",
        art: "compile",
      },
    ],
    columns: [
      {
        links: [
          {
            title: "Migrate",
            description:
              "From Tailwind, StyleX, styled-components or CSS Modules, with a codemod",
            href: "/migrate",
            icon: ArrowDataTransferHorizontalIcon,
            scene: "heritage-street",
          },
          {
            title: "Compare",
            description: "Next to StyleX, Panda and Tailwind",
            href: "/compare",
            icon: GitCompareIcon,
            scene: "still-water",
          },
          {
            title: "In your editor",
            description: "The CSS on every element",
            href: "/editor",
            icon: CommandLineIcon,
            scene: "turquoise-lake",
          },
        ],
      },
      {
        links: [
          {
            title: "Playground",
            description: "Compile in your browser",
            href: PLAYGROUND,
            icon: PlayIcon,
            scene: "turquoise-lake",
          },
          {
            title: "Ecosystem",
            description: "Packages, bundlers and their status",
            href: "/ecosystem",
            icon: PackageIcon,
            scene: "rock-garden",
          },
          {
            title: "Kirana UI",
            description: "shadcn/ui's design system, on your framework",
            href: "/ui",
            icon: ComponentIcon,
            scene: "misty-hills",
          },
        ],
      },
    ],
  },
  {
    title: "Docs",
    featured: [
      {
        title: "Quick start",
        description:
          "Pick your framework: install, add the plugin, write a style.",
        href: "/docs/start/quick-start",
        icon: Rocket01Icon,
        scene: "highlands",
        art: "start",
      },
      {
        title: "Moving a project",
        description:
          "From Tailwind, StyleX, styled-components or CSS Modules, and how to check nothing changed.",
        href: "/docs/migration/from-tailwind",
        icon: ArrowDataTransferHorizontalIcon,
        scene: "heritage-street",
        art: "migrate",
      },
    ],
    columns: [
      {
        links: [
          {
            title: "Learn",
            description: "The model, styling, tokens",
            href: "/docs",
            icon: BookOpen01Icon,
            scene: "highlands",
          },
          {
            title: "Frameworks",
            description: "A guide for each framework and bundler",
            href: "/docs/frameworks/overview",
            icon: Layers01Icon,
            scene: "misty-hills",
          },
          {
            title: "Reference",
            description: "API, CLI and every diagnostic",
            href: "/docs/reference/api",
            icon: SourceCodeIcon,
            scene: "crater-lake",
          },
          {
            title: "For agents",
            description: "Skills, llms.txt, JSON checks, MCP",
            href: "/docs/project/agent-skills",
            icon: RoboticIcon,
            scene: "old-hall",
          },
        ],
      },
    ],
  },
  {
    title: "Community",
    featured: [],
    columns: [
      {
        title: "Follow",
        links: [
          {
            title: "Blog",
            description: "Notes from building Kirana",
            href: "/blog",
            icon: News01Icon,
            scene: "lighthouse-coast",
          },
          {
            title: "Changelog",
            description: "What changed, and when",
            href: "/changelog",
            icon: Clock01Icon,
            scene: "forest-falls",
          },
          {
            title: "Roadmap",
            description: "What is built, and what comes next",
            href: "/docs/project/roadmap",
            icon: Route01Icon,
            scene: "old-hall",
          },
          {
            title: "Showcase",
            description: "What is built with it",
            href: "/showcase",
            icon: SparklesIcon,
            scene: "city-dusk",
          },
        ],
      },
      {
        title: "Take part",
        links: [
          {
            title: "Open source",
            description: "Why it is free, and stays so",
            href: "/open-source",
            icon: UserGroupIcon,
            scene: "old-hall",
          },
          {
            title: "Contributing",
            description: "Report, document, write code",
            href: "/docs/project/contributing",
            icon: GitBranchIcon,
            scene: "old-hall",
          },
          {
            title: "License",
            description: "MIT, and what it builds on",
            href: "/license",
            icon: JusticeScale01Icon,
            scene: "old-hall",
          },
          {
            title: "Brand",
            description: "The mark, colour, type and scenery",
            href: "/brand",
            icon: Image01Icon,
            scene: "highlands",
          },
        ],
      },
      {
        title: "Support",
        links: [
          SPONSOR,
          {
            title: "Partners",
            description: "The services Kirana runs on",
            href: "/partners",
            icon: HandshakeIcon,
            scene: "old-hall",
          },
        ],
      },
    ],
  },
]

/** The footer's link groups. */
export const FOOTER: readonly {
  title: string
  links: readonly { label: string; href: string }[]
}[] = [
  {
    title: "Learn",
    links: [
      { label: "Introduction", href: "/docs" },
      { label: "Why Kirana", href: "/why" },
      { label: "In your editor", href: "/editor" },
      { label: "Quick start", href: "/docs/start/quick-start" },
      { label: "Installation", href: "/docs/start/installation" },
      { label: "Frameworks", href: "/docs/frameworks/overview" },
      { label: "Mental model", href: "/docs/start/mental-model" },
      { label: "How it works", href: "/docs/start/how-it-works" },
      { label: "From Tailwind", href: "/docs/migration/from-tailwind" },
      { label: "From StyleX", href: "/docs/migration/from-stylex" },
      {
        label: "From styled-components",
        href: "/docs/migration/from-styled-components",
      },
      { label: "From CSS Modules", href: "/docs/migration/from-css-modules" },
    ],
  },
  {
    title: "Reference",
    links: [
      { label: "API", href: "/docs/reference/api" },
      { label: "Configuration", href: "/docs/reference/config" },
      { label: "CLI", href: "/docs/tooling/cli" },
      { label: "Diagnostics", href: "/docs/tooling/diagnostics" },
      { label: "Lint", href: "/docs/tooling/lint" },
      { label: "Editor support", href: "/docs/tooling/editor" },
      { label: "The compiler", href: "/compiler" },
      { label: "Compare", href: "/compare" },
      { label: "Playground", href: PLAYGROUND },
    ],
  },
  {
    title: "Project",
    links: [
      { label: "Blog", href: "/blog" },
      { label: "Changelog", href: "/changelog" },
      { label: "What works today", href: "/docs/project/status" },
      { label: "Roadmap", href: "/docs/project/roadmap" },
      { label: "Ecosystem", href: "/ecosystem" },
      { label: "Kirana UI", href: "/ui" },
      { label: "Showcase", href: "/showcase" },
      { label: "Contributing", href: "/docs/project/contributing" },
      { label: "Sponsor", href: "/sponsors" },
      { label: "Partners", href: "/partners" },
      { label: "Open source", href: "/open-source" },
      { label: "License", href: "/license" },
      { label: "Brand", href: "/brand" },
      { label: "For LLMs", href: "/docs/project/llms" },
      { label: "Agent skills", href: "/docs/project/agent-skills" },
    ],
  },
]
