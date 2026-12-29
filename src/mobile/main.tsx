import React from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LockGate } from "./LockGate";
import { MobileApp } from "./MobileApp";
import "@/styles/tokens.css";
import "@/styles/themes.css";
import "@/styles/globals.css";
import "@/styles/markdown.css";
import "@/styles/code-themes.css";
import "@/components/error-boundary.css";
import "@/components/menu.css";
import "@/components/status-light.css";
import "@/components/button.css";
import "@/components/filter-chip.css";
import "@/components/spinner.css";
import "@/components/switch.css";
import "@/components/segmented.css";
import "@/components/inline-confirm.css";
import "@/app/shell.css";
import "@/domains/inbox/inbox.css";
import "@/domains/agent/files.css";
import "@/domains/transcript/transcript.css";
import "@/domains/agentChat/chat.css";
import "@/domains/agentChat/images.css";
import "@/domains/agentChat/latest.css";
import "@/domains/agentChat/cards.css";
import "@/domains/agentChat/composer.css";
import "@/domains/agentChat/questions.css";
import "@/domains/agentChat/attachments.css";
import "@/domains/agentChat/subagents.css";
import "@/domains/agentChat/background.css";
import "@/domains/agentChat/mcp.css";
import "@/domains/agentChat/compact.css";
import "./mobile.css";
import "./agents.css";
import "./terminal.css";
import "./boards.css";
import "./photos.css";

const root = document.getElementById("root");
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <ErrorBoundary>
        <LockGate>
          <MobileApp />
        </LockGate>
      </ErrorBoundary>
    </React.StrictMode>
  );
}
