"use client";

import React from "react";
import { motion, useReducedMotion } from "motion/react";
import { SiInstagram, SiKick, SiTiktok, SiTwitch, SiYoutube } from "react-icons/si";

const footerLinks = {
  Produto: [
    { label: "Recursos", href: "#features" },
    { label: "Como funciona", href: "#how-it-works" },
    { label: "Estúdio 9:16", href: "#features" },
    { label: "Beta Gratuito", href: "#pricing" },
    { label: "FAQ", href: "#faq" },
  ],
  Plataformas: [
    { label: "Conectar Twitch", href: "/auth/twitch" },
    { label: "Conectar Kick", href: "/auth/kick" },
    { label: "Publicar no TikTok", href: "#how-it-works" },
    { label: "Instagram Reels", href: "#how-it-works" },
    { label: "YouTube Shorts", href: "#how-it-works" },
  ],
  Clipadores: [
    { label: "Casos de uso", href: "#customers" },
    { label: "Radar ao vivo (60s)", href: "#features" },
    { label: "Download MP4", href: "#features" },
    { label: "Detecção de webcam IA", href: "#features" },
    { label: "Contato por e-mail", href: "mailto:filipegomesdejesus2005@gmail.com" },
  ],
  Legal: [
    { label: "Termos de Uso", href: "/terms" },
    { label: "Política de Privacidade", href: "/privacy" },
    { label: "Exclusão de Dados", href: "/privacy#exclusao-de-dados" },
    { label: "Segurança OAuth", href: "#faq" },
  ],
};

const socialLinks = [
  {
    name: "Twitch",
    href: "/auth/twitch",
    icon: <SiTwitch className="size-5 text-[#9146FF]" />,
  },
  {
    name: "Kick",
    href: "/auth/kick",
    icon: <SiKick className="size-5 text-[#22c55e] dark:text-[#53FC18]" />,
  },
  {
    name: "TikTok",
    href: "#how-it-works",
    icon: <SiTiktok className="size-5 text-neutral-900 dark:text-white" />,
  },
  {
    name: "Instagram Reels",
    href: "#how-it-works",
    icon: <SiInstagram className="size-5 text-[#E4405F]" />,
  },
  {
    name: "YouTube Shorts",
    href: "#how-it-works",
    icon: <SiYoutube className="size-5 text-[#FF0000]" />,
  },
];

export function Footer() {
  const reduceMotion = useReducedMotion();

  return (
    <footer className="relative overflow-hidden bg-white px-4 pt-16 pb-10 sm:px-6 lg:px-8 dark:bg-neutral-950">
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4 lg:grid-cols-6">
          {Object.entries(footerLinks).map(([category, links]) => (
            <div key={category} className="col-span-1">
              <h3 className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                {category}
              </h3>
              <ul className="mt-4 space-y-2">
                {links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="text-sm text-neutral-600 transition-colors hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          <div className="col-span-2 mt-8 md:col-span-4 lg:col-span-2 lg:mt-0">
            <a href="#top" className="flex w-fit items-center gap-2">
              <span
                aria-hidden
                className="grid size-8 place-items-center rounded-lg bg-linear-to-b from-[#9146FF] to-[#6d28d9]"
              >
                <svg viewBox="0 0 24 24" className="size-4.5">
                  <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="#fff" />
                </svg>
              </span>
              <span className="text-lg font-medium tracking-tight text-neutral-900 dark:text-neutral-100">
                Viral Radar
              </span>
            </a>
            <p className="mt-4 max-w-xs text-sm text-neutral-600 dark:text-neutral-400">
              100% gratuito no Beta Aberto: cortes da Twitch e Kick em 9:16
              prontos para TikTok, Instagram Reels e YouTube Shorts.
            </p>
            <div className="mt-6 flex items-center gap-4">
              {socialLinks.map((social) => (
                <a
                  key={social.name}
                  href={social.href}
                  className="opacity-80 transition-opacity hover:opacity-100"
                  aria-label={social.name}
                  title={social.name}
                >
                  {social.icon}
                </a>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-12 border-t border-neutral-200 pt-8 dark:border-neutral-800">
          <p className="text-center text-sm text-neutral-500 dark:text-neutral-400">
            © {new Date().getFullYear()} Viral Radar · Beta Aberto Gratuito. Todos os direitos reservados.
          </p>
        </div>
      </div>

      <div
        aria-hidden
        className="pointer-events-none relative mx-auto -mb-[9%] flex max-w-[1080px] items-center justify-center gap-2 px-4 pb-2 text-center text-[4rem] leading-none font-bold text-neutral-100 sm:-mb-[6%] sm:text-[8rem] md:text-[9rem] lg:text-[11rem] xl:text-[13rem] dark:text-neutral-900"
      >
        <motion.div
          animate={reduceMotion ? undefined : { opacity: [1, 0.55, 1] }}
          transition={{ duration: 4, ease: "easeInOut", repeat: Infinity }}
          className="text-white drop-shadow-xl drop-shadow-black/10 dark:text-neutral-950 dark:drop-shadow-white/10"
        >
          Viral Radar
        </motion.div>
        <div className="absolute bottom-0 left-0 z-20 h-[20%] w-full bg-linear-to-b from-transparent via-white to-white dark:via-neutral-950 dark:to-neutral-950"></div>
      </div>
    </footer>
  );
}
