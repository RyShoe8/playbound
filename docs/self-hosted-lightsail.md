# PlayBound Self-Hosted on Lightsail

## Offline preview

Open **PlayBound Lightsail Preview** on the development desktop. In My Servers, select a region and Ubuntu 24.04 or Windows Server 2022. Choose **Show plans**, **Simulate deployment**, then manage the simulated OpenArena server. Change maps and try removal. The prices and provider responses are examples. A simulated server cannot accept game connections.

The shortcut starts launcher/scripts/lightsail-preview.cjs in development Electron. It forces the offline fixture, uses a separate profile and never needs an AWS account. The normal packaged launcher cannot enable live provisioning.

## Local checks

From launcher, run `node --test services/selfHosted/*.test.js services/workspaceApi.test.js`. The installed Windows service test is opt-in. Use scripts/smoke/lightsail.spec.js for the offline launcher flow. From the repository root, self-hosted/ci/connector_test.py and self-hosted/ci/connector/Offline.csproj exercise the Ubuntu and Windows connectors with simulated responses. Platform integration tests are in platform/src/lib/selfHosted.

## Deferred qualification

1. After approval for runner minutes, manually dispatch Self-Hosted clean machine qualification on main with approve_minutes enabled. Check Ubuntu 24.04 and Windows Server 2022 and 2025 separately. The jobs use disposable GitHub-hosted machines. Windows 2025 qualification does not offer that image in the Lightsail picker.
2. Before a paid test, confirm the private pilot account has a free machine seat. Enable SELF_HOSTED_PRIVATE_TEST and SELF_HOSTED_LIGHTSAIL with value 1 only for the intended deployment. Verify the trusted edge supplies a non-spoofable x-real-ip for both launcher and VM. The pilot requires public IPv4. Pairing binds the reservation to the expected VM address. Unclaimed reservations expire after 30 minutes.
3. For Windows, sign and timestamp the host installer and verify the published artifact. Configure PB_HOST_URL on the approved mirror, PB_HOST_SHA256 and PB_HOST_SIGNER (certificate thumbprint). Keep the unsigned local test build out of the release path.
4. Use AWS CLI v2 browser sign-in with the playbound-hosting profile. Check the target account, supported region, image, plan, cost and API permissions before ordering. Do not paste credentials into PlayBound. The development launcher requires the Lightsail pilot, a separate --lightsail-live flag, PLAYBOUND_LIGHTSAIL_LIVE=1 and no smoke fixture. It asks for confirmation before creation.
5. Test one new disposable instance at a time. Verify its inbound rules allow only UDP 27960 from the tester's public IPv4 /32. Check enrollment, map change, remote join, launcher shutdown, reconnect and restart. Do not expose management ports or open public parties during this test.
6. If provisioning times out, refresh and check the AWS console for the generated name before retrying. Never assume a timeout canceled a billable request. Remove the pilot instance and verify deletion in AWS, then check the machine seat was released. Closing PlayBound or stopping OpenArena does not delete the instance. Keep lightsail-pilot.json until cleanup is verified.
