import type { Metadata } from "next";
import RoomView from "~/components/room/RoomView";

export const metadata: Metadata = { title: "Board · CanvasCraft" };

export default async function RoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoomView roomId={id} />;
}
