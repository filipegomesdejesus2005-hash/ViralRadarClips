import { Hero } from '@/components/saas-landing-page/hero';
import { AuthErrorBanner } from '@/components/landing/AuthErrorBanner';
import { OAuthLoginProvider } from '@/components/landing/OAuthLoginModal';
import { Features } from '@/components/saas-landing-page/features';
import { HowItWorks } from '@/components/saas-landing-page/how-it-works';
import { Testimonials } from '@/components/saas-landing-page/testimonials';
import { Pricing } from '@/components/saas-landing-page/pricing';
import { FAQ } from '@/components/saas-landing-page/faq';
import { CTA } from '@/components/saas-landing-page/cta';
import { Footer } from '@/components/saas-landing-page/footer';

export default function HomePage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#070B0A] font-sans text-[#F4F7F6] antialiased selection:bg-emerald-500/20 selection:text-emerald-200">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[520px] bg-[radial-gradient(ellipse_70%_48%_at_32%_-12%,rgba(16,185,129,0.11),transparent_70%),radial-gradient(ellipse_55%_42%_at_84%_0%,rgba(139,92,246,0.09),transparent_70%)]"
      />
      <OAuthLoginProvider>
        <div className="relative z-10">
          <AuthErrorBanner />
          <main>
            <Hero />
            <HowItWorks />
            <Features />
            <Testimonials />
            <Pricing />
            <FAQ />
            <CTA />
          </main>
          <Footer />
        </div>
      </OAuthLoginProvider>
    </div>
  );
}
