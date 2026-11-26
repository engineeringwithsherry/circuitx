"use client";

import { useNav } from "@/lib/nav-store";
import { Sidebar, MobileDrawer } from "@/components/layout/sidebar";
import { TopBar } from "@/components/layout/topbar";
import { DashboardPage } from "@/components/pages/dashboard";
import { NewAnalysisPage } from "@/components/pages/new-analysis";
import { EditorPage } from "@/components/pages/editor";
import { UploadPage } from "@/components/pages/upload";
import { MethodsPage } from "@/components/pages/methods";
import { ComparePage } from "@/components/pages/compare";
import { SavedCircuitsPage } from "@/components/pages/saved-circuits";
import { LearningPage } from "@/components/pages/learning";
import { PracticePage } from "@/components/pages/practice";
import { SharingPage } from "@/components/pages/sharing";
import { AboutPage } from "@/components/pages/about";
import { SettingsPage } from "@/components/pages/settings";
import { useEffect } from "react";

export default function Home() {
  const { page } = useNav();

  // Scroll to top whenever the page changes.
  useEffect(() => {
    const el = document.getElementById("cx-main");
    if (el) el.scrollTo({ top: 0 });
  }, [page]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0B1120] text-slate-100">
      <Sidebar />
      <MobileDrawer />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main id="cx-main" className="cx-scroll flex-1 overflow-y-auto">
          {page === "dashboard" && <DashboardPage />}
          {page === "new-analysis" && <NewAnalysisPage />}
          {page === "editor" && <EditorPage />}
          {page === "upload" && <UploadPage />}
          {page === "methods" && <MethodsPage />}
          {page === "compare" && <ComparePage />}
          {page === "saved-circuits" && <SavedCircuitsPage />}
          {page === "learning" && <LearningPage />}
          {page === "practice" && <PracticePage />}
          {page === "sharing" && <SharingPage />}
          {page === "about" && <AboutPage />}
          {page === "settings" && <SettingsPage />}
        </main>
      </div>
    </div>
  );
}
