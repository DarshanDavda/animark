import ScheduleView from "@/components/ScheduleView";

export const metadata = { title: "Schedule" };

export default function SchedulePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="font-display text-[28px] sm:text-[40px]">Schedule</h1>
      <p className="mt-2 max-w-[68ch] text-muted">Episodes airing this week. Pick a day to see what airs and when.</p>
      <ScheduleView />
    </div>
  );
}
