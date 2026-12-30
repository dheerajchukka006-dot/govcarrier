import React from 'react';

export const PrivacyPage: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16 space-y-8">
      <div>
        <p className="text-xs font-semibold text-[#7050D8]">Governance & Privacy</p>
        <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#211B35]">
          Privacy Policy & Terms of Use
        </h1>
      </div>

      <div className="elevated-card rounded-3xl p-6 sm:p-10 space-y-6 text-sm text-[#211B35] leading-relaxed">
        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Independent Platform Notice</h2>
          <p className="text-[#77718B]">
            GovCareer is an independent recruitment intelligence platform designed to help Indian candidates discover publicly available official government notifications. GovCareer is not affiliated with UPSC, SSC, RRB, Defence forces, banks, PSUs, or any central or state government department.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Data Collection & User Privacy</h2>
          <p className="text-[#77718B]">
            Personal details such as date of birth, educational qualification, marks, experience, and voluntary category selection are collected solely to run deterministic eligibility checks inside your account. Private user documents are strictly isolated per authenticated user ID via database security rules.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">AI Assistance Disclaimer</h2>
          <p className="text-[#77718B]">
            AI-powered study plans, practice questions, and administrative draft extraction use server-side Gemini models. AI practice questions are never represented as official previous year papers, and final eligibility is always determined by the relevant recruiting authority.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-lg font-bold">Official Application Verification</h2>
          <p className="text-[#77718B]">
            GovCareer never collects government application fees and directs applicants only to verified official portals. Always confirm final dates, relaxations, and instructions in the official PDF published by the recruiting authority.
          </p>
        </section>
      </div>
    </div>
  );
};
