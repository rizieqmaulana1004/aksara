"use client";

import { Suspense } from "react";
import { ChatClient } from "@/components/ChatClient";
import { useI18n } from "@/lib/i18n";

export default function ChatPage() {
  const { t } = useI18n();
  return (
    <div className="py-6">
      <h1 className="aks-page-title">{t["chat.title"]}</h1>
      <div className="mt-5">
        <Suspense fallback={null}>
          <ChatClient />
        </Suspense>
      </div>
    </div>
  );
}
