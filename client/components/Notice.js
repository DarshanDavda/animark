import Screentone from "@/components/Screentone";

// Empty and error states: screentone with a plain, specific message.
export default function Notice({ children, className = "" }) {
  return (
    <Screentone className={`rounded-[4px] border border-tone px-4 py-10 text-center ${className}`} role="status">
      <p className="mx-auto max-w-prose bg-ink px-3 py-1 text-paper">{children}</p>
    </Screentone>
  );
}
