"use client";

import { SiKick, SiTwitch } from "react-icons/si";
import {
  Button,
  Section,
  surfaces,
  text,
} from "@/components/saas-landing-page/ui";
import { cn } from "@/lib/utils";

export function CTA() {
  return (
    <Section id="contact" className="pt-0 md:pt-0">
      <div
        className={cn(
          "grid grid-cols-1 overflow-hidden rounded-3xl ring-1 ring-black/8 md:grid-cols-3 dark:ring-white/10",
          surfaces.tinted,
        )}
      >
        <div className="flex flex-col items-start gap-5 p-8 md:col-span-2 md:p-12">
          <h2 className="text-3xl font-medium tracking-tight text-balance text-neutral-900 sm:text-4xl dark:text-white">
            Seu próximo corte viral já está acontecendo ao vivo
          </h2>
          <p className={cn(text.lead, "max-w-lg")}>
            Conecte sua conta da Twitch ou da Kick e transforme lives em cortes
            9:16 prontos para TikTok, YouTube Shorts e X em minutos.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <Button href="/auth/twitch">
              <SiTwitch className="mr-2 size-4 text-[#a78bfa]" />
              Entrar com Twitch
            </Button>
            <Button href="/auth/kick" variant="outline">
              <SiKick className="mr-2 size-4 text-[#22c55e] dark:text-[#53FC18]" />
              Entrar com Kick
            </Button>
          </div>
        </div>
        <figure className="flex flex-col justify-center gap-4 border-t border-black/8 p-8 md:border-t-0 md:border-l md:p-12 dark:border-white/10">
          <blockquote className="text-base text-pretty text-neutral-800 dark:text-neutral-200">
            &quot;Saí de 2 horas garimpando VOD para postar 5 cortes em 9:16 no
            TikTok, YouTube Shorts e X antes mesmo da live terminar.&quot;
          </blockquote>
          <figcaption className="flex items-center gap-3">
            <img
              src="https://assets.aceternity.com/avatars/1.webp"
              alt="Gabriel Nogueira"
              width={40}
              height={40}
              className="size-10 shrink-0 rounded-full object-cover outline -outline-offset-1 outline-black/10 dark:outline-white/10"
            />
            <div>
              <p className="text-sm font-medium text-neutral-900 dark:text-white">
                Gabriel Nogueira
              </p>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Clipador · Cortes Twitch &amp; Kick
              </p>
            </div>
          </figcaption>
        </figure>
      </div>
    </Section>
  );
}
