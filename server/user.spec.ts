/** @jest-environment node */
import { createPubSub } from "@graphql-yoga/subscription";
import { createUser, UserPubSubConfig } from "./user";

const setup = () => {
  const left: Array<string> = [];
  const joined: Array<string> = [];
  const user = createUser({
    sendUserConnectedMessage: ({ name }) => joined.push(name),
    sendUserDisconnectedMessage: ({ name }) => left.push(name),
    pubSub: createPubSub<UserPubSubConfig>(),
  });
  const connect = (connectionId: string) =>
    user.userConnects({ id: "zoe", name: "Zoé", connectionId });
  return { user, connect, left, joined };
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("garde un joueur dont l'ancienne connexion expire après la nouvelle", () => {
  const { user, connect, left, joined } = setup();
  connect("wifi");
  connect("4g");
  user.userDisconnects("zoe", "wifi");
  jest.advanceTimersByTime(60000);
  expect(user.get("zoe")?.name).toBe("Zoé");
  expect(left).toEqual([]);
  expect(joined).toEqual(["Zoé"]);
});

it("retire un joueur dont toutes les connexions sont fermées", () => {
  const { user, connect, left } = setup();
  connect("a");
  connect("b");
  user.userDisconnects("zoe", "a");
  user.userDisconnects("zoe", "b");
  jest.advanceTimersByTime(9000);
  expect(user.get("zoe")).not.toBeNull();
  jest.advanceTimersByTime(2000);
  expect(user.get("zoe")).toBeNull();
  expect(left).toEqual(["Zoé"]);
});

it("garde un joueur qui revient juste après une coupure", () => {
  const { user, connect, left, joined } = setup();
  connect("a");
  user.userDisconnects("zoe", "a");
  jest.advanceTimersByTime(5000);
  connect("b");
  jest.advanceTimersByTime(60000);
  expect(user.get("zoe")).not.toBeNull();
  expect(left).toEqual([]);
  expect(joined).toEqual(["Zoé"]);
});
