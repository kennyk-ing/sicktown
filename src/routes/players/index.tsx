import { createFileRoute, Link } from "@tanstack/react-router";
import * as playersApi from "#/features/players/api";

export const Route = createFileRoute("/players/")({
  component: RouteComponent,
  loader: () => playersApi.listPlayers(),
});

function RouteComponent() {
  const players = Route.useLoaderData();

  return (
    <>
      <h1>Players:</h1>
      <p>Player Count: {players.length}</p>
      <Link to="/players/new">Add New Player</Link>
      {players.length > 0 ? (
        <ul>
          {players.map((player) => (
            <li key={player.id}>
              <Link to="/players/$playerId" params={{ playerId: player.id }}>
                {player.firstName} {player.lastName}
              </Link>
              {" - "}
              {player.isActive ? "active" : "inactive"}
            </li>
          ))}
        </ul>
      ) : (
        <p>No players found</p>
      )}
    </>
  );
}
