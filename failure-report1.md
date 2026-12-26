Backend Startup Failure Report
Summary

The backend initially stopped during database startup because its configured database connections did not match the databases Docker was exposing.

The PostgreSQL password error was misleading: the backend was reaching a different PostgreSQL listener on port 5432 than the intended Docker database.

After separating the Docker port, startup progressed and revealed a second issue: the MongoDB container had been initialized without authentication, while the backend URI included credentials.

Both connection settings were corrected, and npm run dev then started the API successfully.

What Caused the Failures

1. PostgreSQL: Port 5432 Reached the Wrong Server

The backend's DATABASE_URL pointed to localhost:5432. On Windows, port 5432 had multiple listeners:

A locally installed PostgreSQL service was listening on IPv4.
Docker Desktop was forwarding the container port through a separate listener.

As a result, localhost:5432 could direct the backend to the local PostgreSQL service rather than the hostel-postgres container.

That server did not have the expected hostel_admin credentials, which produced the authentication error.

The container's healthy status only showed that PostgreSQL was running and responding to its health check. It did not prove that the backend was connecting to that same instance.

2. MongoDB: The Running Container Had No Authentication Configured

The backend's MONGODB_URI included a username and password. However, inspection of the running hostel-mongodb container showed that its initialization username and password were empty.

MongoDB was accepting unauthenticated connections, so the credentialed URI failed authentication.

This issue surfaced only after the PostgreSQL connection was fixed.

How to Find the Root Cause

Use checks that distinguish between a running server and a backend that has reached the intended server using valid credentials.

Step 1: Find the Application's Connection Settings

Search the backend for its database configuration:

bash
rg -n "DATABASE*URL|MONGODB_URI|POSTGRES*|MONGO*INITDB*" .

Check:

The host and port in DATABASE_URL.
The database username and name.
The host and port in MONGODB_URI.
Whether Docker Compose expects passwords from environment variables.

Keep password values private when inspecting or sharing this output.

Step 2: Check Which Docker Containers Are Running
bash
docker ps

This confirms that containers exist and shows published ports. It does not establish that the application is using those containers.

Step 3: Check Who Owns the Host Ports on Windows

For example:

powershell
Get-NetTCPConnection -LocalPort 5432 -State Listen |
Select-Object LocalAddress, LocalPort, OwningProcess

Get-Process -Id <PID>

In this case, port inspection showed a local PostgreSQL process as well as Docker Desktop's port forwarding.

That was the clue that localhost:5432 could reach a different server.

Step 4: Inspect the Running Containers' Initialization Settings
bash
docker inspect hostel-postgres
docker inspect hostel-mongodb

Avoid printing passwords in shared output.

Check whether the MongoDB container has its initialization username and password configured, and confirm the Compose file's port mapping and volume.

Step 5: Test Each Database Connection Independently

The backend startup sequence connects to PostgreSQL and then MongoDB.

Test each separately so the first failure does not hide the next one.

For PostgreSQL, verify that a connection through the intended host port accepts the credentials from DATABASE_URL.

For MongoDB, verify whether the running server expects authentication and whether the URI matches that setup.

A container health check is not a substitute for testing the backend's credentials and connection endpoint.

What Was Changed
Moved Docker PostgreSQL to host port 5433.

The Compose mapping now uses 127.0.0.1:5433:5432, and the backend's DATABASE_URL points to port 5433. This avoids the local PostgreSQL listener on port 5432.

Matched PostgreSQL credentials.

The PostgreSQL role password and the backend's local DATABASE_URL were synchronized.

Matched the MongoDB URI to the running container.

Since the existing MongoDB container was initialized without authentication, the local MONGODB_URI was changed to connect without credentials.

Preserved the PostgreSQL data volume.

The PostgreSQL container was recreated without deleting its volume.

How to Apply the Fix Step by Step

For this project's current local setup:

1. Make Sure the Containers Are Running
   bash
   docker ps

2. Confirm the PostgreSQL Port Mapping

In infrastructure/docker-compose.yml:

yaml
ports:

- "127.0.0.1:5433:5432"

3. Confirm the Backend's PostgreSQL Configuration

Confirm that the backend's .env uses port 5433 in DATABASE_URL and that its credentials match the PostgreSQL role.

4. Confirm the MongoDB Configuration

Confirm that MONGODB_URI points to the local MongoDB container without credentials, since that container is currently running without authentication.

5. Start the Backend

From the backend directory:

bash
npm run dev

6. Verify the Startup Messages

Look for all of these messages:

text
PostgreSQL connected successfully.
MongoDB connected successfully.
All databases connected successfully.
Hostel Management API started

If You Later Enable MongoDB Authentication

The current local MongoDB container was initialized without authentication.

Adding username and password variables to Compose later may not create a user in an existing data volume, because initialization variables are generally applied when the database volume is first initialized.

If you want authentication enabled later:

Create or verify the MongoDB user in the existing database.
Make sure the container runs with authentication enabled.
Update MONGODB_URI with that user and the correct authSource.

Avoid deleting the MongoDB volume as a shortcut, since it may contain data.

Files Updated
.env — F:/hostel-management/hostel-management-backend/.env
docker-compose.yml — F:/hostel-management/hostel-management-backend/infrastructure/docker-compose.yml
Final Verification

Startup was verified successfully:

PostgreSQL connected successfully.
MongoDB connected successfully.
All database connections were established.
The Hostel Management API started on port 5000.

Result: The backend startup failure was resolved, and the API was running successfully.
