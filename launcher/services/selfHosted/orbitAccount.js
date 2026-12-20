"use strict";
// Do not use the SDK default credential chain: launcher operators and players
// can have unrelated AWS credentials, profiles and endpoint overrides.
const { setTimeout: wait } = require("node:timers/promises");
const {
  SSOOIDCClient,
  RegisterClientCommand,
  StartDeviceAuthorizationCommand,
  CreateTokenCommand,
} = require("@aws-sdk/client-sso-oidc");
const {
  SSOClient,
  ListAccountsCommand,
  ListAccountRolesCommand,
  GetRoleCredentialsCommand,
} = require("@aws-sdk/client-sso");
const { STSClient, GetCallerIdentityCommand } = require("@aws-sdk/client-sts");
const lightsail = require("@aws-sdk/client-lightsail");
const commands = {
  "get-instance": "GetInstance",
  "get-instances": "GetInstances",
  "get-regions": "GetRegions",
  "get-blueprints": "GetBlueprints",
  "get-bundles": "GetBundles",
  "create-instances": "CreateInstances",
  "get-instance-port-states": "GetInstancePortStates",
  "put-instance-public-ports": "PutInstancePublicPorts",
  "delete-instance": "DeleteInstance",
};
const options = (region) => ({
  region,
  maxAttempts: 1,
  ignoreConfiguredEndpointUrls: true,
  useFipsEndpoint: false,
  useDualstackEndpoint: false,
});
async function call(client, command) {
  try {
    return await client.send(command, {
      abortSignal: AbortSignal.timeout(40000),
    });
  } finally {
    client.destroy();
  }
}
async function send(region, op, input, credentials) {
  const config = options(region);
  if (op === "register")
    return call(new SSOOIDCClient(config), new RegisterClientCommand(input));
  if (op === "authorize")
    return call(
      new SSOOIDCClient(config),
      new StartDeviceAuthorizationCommand(input),
    );
  if (op === "token")
    return call(new SSOOIDCClient(config), new CreateTokenCommand(input));
  if (op === "accounts")
    return call(new SSOClient(config), new ListAccountsCommand(input));
  if (op === "roles")
    return call(new SSOClient(config), new ListAccountRolesCommand(input));
  if (op === "credentials")
    return call(new SSOClient(config), new GetRoleCredentialsCommand(input));
  if (!credentials) throw Error("Connect your AWS account.");
  if (op === "get-caller-identity")
    return call(
      new STSClient({ ...config, credentials }),
      new GetCallerIdentityCommand({}),
    );
  if (!Object.hasOwn(commands, op)) throw Error("Unsupported AWS action.");
  const Command = lightsail[commands[op] + "Command"];
  return call(
    new lightsail.LightsailClient({ ...config, credentials }),
    new Command(input),
  );
}
async function pick(message, values) {
  const { dialog } = require("electron");
  for (let i = 0; i < values.length; i += 5) {
    const group = values.slice(i, i + 5);
    const { response } = await dialog.showMessageBox({
      message,
      buttons: [
        "Cancel",
        ...group.map((v) => v.label.replaceAll("&", "&&")),
        ...(i + 5 < values.length ? ["More…"] : []),
      ],
      cancelId: 0,
      defaultId: 0,
      noLink: true,
    });
    if (response <= 0) return;
    if (group[response - 1]) return group[response - 1];
  }
}
async function verify(uri, code, start) {
  const { dialog, shell } = require("electron");
  const { response } = await dialog.showMessageBox({
    message: "Connect your AWS account to PlayBound Orbit?",
    detail:
      "Portal " +
      start +
      "\n\nConfirm the matching code in your AWS browser window: " +
      code +
      "\n\nOnly approve your own sign-in. You’ll choose a role before PlayBound can access Lightsail. Signing in creates no resources.",
    buttons: ["Cancel", "Open AWS sign-in"],
    cancelId: 0,
    defaultId: 0,
  });
  if (response !== 1) return false;
  await shell.openExternal(uri);
  return true;
}
function orbitAccount({
  request = send,
  choose = pick,
  open = verify,
  delay = wait,
  now = Date.now,
} = {}) {
  let credentials,
    expires = 0,
    account;
  function clear() {
    credentials = undefined;
    expires = 0;
    account = undefined;
  }
  function status() {
    if (expires <= now() + 30000) clear();
    return account;
  }
  async function login({ startUrl, homeRegion }, expected) {
    clear();
    if (
      typeof startUrl !== "string" ||
      !/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.awsapps\.com\/start\/?(?:#\/?)?$/i.test(
        startUrl,
      ) ||
      typeof homeRegion !== "string" ||
      !/^(us|ca|eu|ap|sa|af|me|il|mx)-(north|south|east|west|central|northeast|northwest|southeast|southwest)-[1-9]$/.test(
        homeRegion,
      )
    )
      throw Error(
        "Enter your AWS access portal URL and IAM Identity Center region.",
      );
    const start = startUrl.split("#")[0].replace(/\/$/, "");
    const grantType = "urn:ietf:params:oauth:grant-type:device_code";
    const ask = (op, input) => request(homeRegion, op, input);
    let stage = "register the sign-in";
    try {
      const { clientId, clientSecret } = await ask("register", {
        clientName: "PlayBound Orbit",
        clientType: "public",
        scopes: ["sso:account:access"],
        grantTypes: [grantType],
      });
      const client = { clientId, clientSecret };
      const auth = await ask("authorize", { ...client, startUrl: start });
      const uri = new URL(auth.verificationUri);
      if (
        uri.protocol !== "https:" ||
        uri.port ||
        uri.username ||
        uri.password ||
        !(
          uri.hostname === "device.sso." + homeRegion + ".amazonaws.com" ||
          uri.hostname === homeRegion + ".signin.aws.amazon.com" ||
          uri.hostname === "device.sso.amazonaws.com" ||
          uri.hostname === "signin.aws.amazon.com"
        ) ||
        !/^[A-Z0-9-]{4,20}$/i.test(auth.userCode)
      )
        throw Error();
      const end = now() + Math.min(auth.expiresIn, 600) * 1000;
      const complete = new URL(auth.verificationUriComplete || uri.href);
      if (
        complete.origin !== uri.origin ||
        complete.username ||
        complete.password
      )
        throw Error();
      if (!(await open(complete.href, auth.userCode, start))) return null;
      stage = "complete browser authorization";
      let interval = Math.max(auth.interval || 5, 5),
        accessToken;
      while (now() + interval * 1000 < end) {
        await delay(interval * 1000);
        try {
          ({ accessToken } = await ask("token", {
            ...client,
            grantType,
            deviceCode: auth.deviceCode,
          }));
          break;
        } catch (e) {
          if (e.name === "SlowDownException") interval += 5;
          else if (e.name !== "AuthorizationPendingException") throw e;
        }
      }
      if (!accessToken) throw Error();
      async function list(op, key, body) {
        const results = [];
        let nextToken;
        do {
          const page = await ask(op, { ...body, accessToken, nextToken });
          results.push(...(page[key] || []));
          nextToken = page.nextToken;
        } while (nextToken);
        return results;
      }
      stage = "find assigned AWS accounts";
      const accounts = (await list("accounts", "accountList", {})).filter(
        (a) =>
          /^\d{12}$/.test(a.accountId) &&
          (!expected || a.accountId === expected),
      );
      if (!accounts.length) throw Error();
      const selected = await choose(
        "Select the AWS account that owns your servers",
        accounts.map((a) => ({
          id: a.accountId,
          label: a.accountId + " · " + a.accountName,
        })),
      );
      if (!selected) return null;
      const accountId = selected.id;
      stage = "find an assigned role";
      const roles = await list("roles", "roleList", { accountId });
      if (!roles.length) throw Error();
      const role = await choose(
        "Select the role with Lightsail access",
        roles.map((r) => ({ label: r.roleName })),
      );
      if (!role) return null;
      stage = "verify your AWS role";
      const { roleCredentials: c } = await ask("credentials", {
        accessToken,
        accountId,
        roleName: role.label,
      });
      if (
        !c?.sessionToken ||
        !c.accessKeyId ||
        !c.secretAccessKey ||
        !Number.isFinite(c.expiration) ||
        c.expiration <= now() + 30000
      )
        throw Error();
      const { Account } = await request(
        homeRegion,
        "get-caller-identity",
        {},
        c,
      );
      if (Account !== accountId) throw Error();
      credentials = c;
      expires = c.expiration;
      account = Account;
      return account;
    } catch {
      clear();
      throw Error(
        "Couldn’t " +
          stage +
          ". Check your AWS access portal, home region and permissions, then reconnect.",
      );
    }
  }
  async function aws(region, op, input = {}) {
    if (!status()) throw Error("Connect your AWS account to continue.");
    if (op !== "get-caller-identity" && !Object.hasOwn(commands, op))
      throw Error("Unsupported AWS action.");
    try {
      const result = await request(region, op, input, credentials);
      const key =
        op === "get-blueprints"
          ? "blueprints"
          : op === "get-bundles"
            ? "bundles"
            : null;
      if (key) {
        const all = [...result[key]];
        let token = result.nextPageToken;
        while (token) {
          const page = await request(
            region,
            op,
            { pageToken: token },
            credentials,
          );
          all.push(...page[key]);
          token = page.nextPageToken;
        }
        return { [key]: all };
      }
      return result;
    } catch (e) {
      if (op === "get-instance" && e.name === "NotFoundException") return null;
      if (/ExpiredToken/.test(e.name)) clear();
      throw Error(
        "AWS could not confirm " +
          op +
          ". Check the console and role permissions before retrying.",
      );
    }
  }
  return { login, aws, status, clear };
}
module.exports = { orbitAccount };
