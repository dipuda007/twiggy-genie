"use client";

import { useState } from "react";
import { api, errorText } from "@/lib/client/api";
import { Button } from "../ui/button";
import { ErrorBox } from "../ui/error-box";

/** Opens the chat with a new throwaway account, so nobody has to fill in a form to look around. */
export function DemoButton() {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setStarting(true);
    try {
      await api("/api/auth/demo", "POST");
      // A full page load, so the server renders the chat with the new cookie.
      window.location.assign("/");
    } catch (e) {
      setError(errorText(e));
      setStarting(false);
    }
  }

  return (
    <>
      <Button disabled={starting} onClick={start} className="px-6">
        {starting ? "Opening the demo" : "Try the demo"}
      </Button>
      {error && <ErrorBox>{error}</ErrorBox>}
    </>
  );
}
