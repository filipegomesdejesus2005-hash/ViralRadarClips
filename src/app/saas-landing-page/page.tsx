import { Hero } from "@/components/saas-landing-page/hero";
import { AuthErrorBanner } from "@/components/landing/AuthErrorBanner";
import { Features } from "@/components/saas-landing-page/features";
import { HowItWorks } from "@/components/saas-landing-page/how-it-works";
import { Testimonials } from "@/components/saas-landing-page/testimonials";
import { Pricing } from "@/components/saas-landing-page/pricing";
import { FAQ } from "@/components/saas-landing-page/faq";
import { CTA } from "@/components/saas-landing-page/cta";
import { Footer } from "@/components/saas-landing-page/footer";

export default function SaasLandingPage() {
  return (
    <div className="w-full bg-white dark:bg-neutral-950">
      <AuthErrorBanner />
      <main>
        <Hero />
        <Features />
        <HowItWorks />
        <Testimonials />
        <Pricing />
        <FAQ />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}
