import ReplayView from "~/components/replay/ReplayView";

export const metadata = { title: "Replay · CanvasCraft" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReplayView recordingId={id} />;
}
