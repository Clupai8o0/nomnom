"use client";

/**
 * Camera barcode reading, two ways.
 *
 * Chrome on Android has `BarcodeDetector` built in — no download, no decode
 * loop of our own. Safari does not, and that is most phones, so ZXing is
 * loaded on demand as the fallback. Nobody pays for the library who doesn't
 * need it.
 */

import { useCallback, useEffect, useRef, useState } from "react";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"] as const;

type DetectorLike = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: readonly string[] }) => DetectorLike;
  }
}

export type ScannerState = "idle" | "starting" | "scanning" | "unsupported" | "denied" | "error";

export function useBarcodeScanner(onCode: (code: string) => void)
{
  const video = useRef<HTMLVideoElement | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const [state, setState] = useState<ScannerState>("idle");
  const [message, setMessage] = useState<string | null>(null);

  // The callback changes identity on every render of the page; keeping it in a
  // ref stops that from tearing down the camera mid-scan.
  const handler = useRef(onCode);
  useEffect(() => { handler.current = onCode; }, [onCode]);

  const halt = useCallback(() => {
    stop.current?.();
    stop.current = null;
    const stream = video.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((track) => track.stop());
    if (video.current) {
      video.current.srcObject = null;
    }
    setState("idle");
  }, []);

  /**
   * One scan, then the camera goes off. Leaving it running would fire the
   * callback again on the next frame of the same barcode.
   */
  const found = useCallback((code: string) => {
    halt();
    handler.current(code);
  }, [halt]);

  const start = useCallback(async () => {
    if (!video.current) {
      return;
    }
    setState("starting");
    setMessage(null);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
    } catch (error) {
      const name = (error as { name?: string }).name;
      setState(name === "NotAllowedError" ? "denied" : "unsupported");
      setMessage(name === "NotAllowedError"
        ? "Camera access was declined. Type the number instead."
        : "No camera available here. Type the number instead.");
      return;
    }

    video.current.srcObject = stream;
    await video.current.play().catch(() => undefined);
    setState("scanning");

    if (window.BarcodeDetector) {
      const detector = new window.BarcodeDetector({ formats: FORMATS });
      let running = true;
      stop.current = () => { running = false; };
      const tick = async () => {
        if (!running || !video.current) {
          return;
        }
        const codes = await detector.detect(video.current).catch(() => []);
        if (codes[0]?.rawValue) {
          found(codes[0].rawValue);
          return;
        }
        requestAnimationFrame(() => void tick());
      };
      void tick();
      return;
    }

    // Safari and everything else: pull in the decoder only now.
    const { BrowserMultiFormatReader } = await import("@zxing/browser");
    const reader = new BrowserMultiFormatReader();
    const controls = await reader.decodeFromVideoElement(video.current, (result) => {
      if (result) {
        found(result.getText());
      }
    });
    stop.current = () => controls.stop();
  }, [found]);

  useEffect(() => halt, [halt]);

  return { video, state, message, start, halt };
}
