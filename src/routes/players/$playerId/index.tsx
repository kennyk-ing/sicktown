import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import * as playersApi from "#/features/players/api";
import { idSchema } from "#/lib/validation";

export const Route = createFileRoute("/players/$playerId/")({
  loader: async ({ params }) => {
    const parsedId = idSchema.safeParse(params.playerId);

    if (!parsedId.success) {
      throw notFound();
    }

    const player = await playersApi.findPlayerById({
      data: parsedId.data,
    });

    if (!player) {
      throw notFound();
    }

    return player;
  },
  component: RouteComponent,
});

function RouteComponent() {
  const player = Route.useLoaderData();

  return (
    <>
      <h1>Player Details</h1>
      <p>{`${player.firstName} ${player.lastName}`}</p>
      <p>Status: {player.isActive ? "Active" : "Inactive"}</p>
      <Link to="/players">Return to Players list</Link>
    </>
  );
}
