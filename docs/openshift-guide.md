# OpenShift / Kubernetes guide - Guestbook v2

The graded submission for this course is a set of **10 text answers**: terminal outputs and
code snippets pasted into Coursera (screenshots and file uploads are NOT accepted).
Run the commands below in the Skills Network lab (OpenShift cluster) and paste the real
output of each one.

> In the lab, `<namespace>` is the SN Labs namespace shown in your environment
> (for example `sn-labs-xxxxxxxx`). The images live in `us.icr.io/<namespace>/guestbook`.

## 1. Updated Dockerfile (COPY commands + EXPOSE) - 1 point

Submit the content of `Dockerfile`. It contains:

```dockerfile
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY package*.json ./
COPY server.js ./
COPY public ./public/
RUN addgroup -g 1001 -S nodejs && adduser -S nodeuser -u 1001
RUN chown -R nodeuser:nodejs /app
USER nodeuser
EXPOSE 3000
CMD ["node", "server.js"]
```

## 2. Image pushed to IBM Cloud Container Registry, tagged v1 - 1 point

```bash
ibmcloud cr login
docker build -t us.icr.io/<namespace>/guestbook:v1 .
docker push us.icr.io/<namespace>/guestbook:v1
ibmcloud cr images
```

Paste the full `ibmcloud cr images` table (it shows the repository, the `v1` tag and the digest).

## 3. index.html code with the default title and h1 - 1 point

The default (v1) code of `public/index.html`:

```html
<title>JavaScript Guestbook - v1</title>
...
<h1>JavaScript Guestbook - v1</h1>
```

## 4. Horizontal Pod Autoscaler created - 1 point

```bash
kubectl apply -f deployment.yml
kubectl apply -f hpa.yml
kubectl get hpa
```

Paste the output of `kubectl get hpa` (columns: NAME, REFERENCE, TARGETS, MINPODS,
MAXPODS, REPLICAS, AGE).

## 5. Replica count increased (auto-scaling works) - 2 points

Generate CPU load in a second terminal:

```bash
kubectl run -i --tty load-generator --rm --image=busybox --restart=Never -- \
  /bin/sh -c "while sleep 0.01; do wget -q -O- http://guestbook:3000/hello; done"
```

Then watch the replicas grow:

```bash
kubectl get hpa
kubectl get deployment guestbook
kubectl get pods
```

Paste the output showing REPLICAS above 1 (for example 3/5) and the extra running pods.

## 6. Updated image pushed through Docker (with digest line) - 2 points

```bash
docker build -t us.icr.io/<namespace>/guestbook:v2 .
docker push us.icr.io/<namespace>/guestbook:v2
```

Paste the whole push output, including the last line
`v2: digest: sha256:... size: ...`.

## 7. Updated deployment applied - 1 point

```bash
kubectl apply -f deployment.yml
```

Paste the output, which should read `deployment.apps/guestbook configured`
(or `created` the first time).

## 8. Updated index.html code (Guestbook - v2) - 2 points

```html
<title>Guestbook - v2</title>
...
<h1>Guestbook - v2</h1>
```

## 9. Deployment log with CPU-related changes - 2 points

Change the CPU limits in `deployment.yml` (for example `cpu: 100m` limit / `cpu: 50m` request),
apply it and capture the log:

```bash
kubectl apply -f deployment.yml
kubectl rollout status deployment/guestbook
kubectl describe deployment guestbook
```

Paste the output of `kubectl describe deployment` (it shows the CPU `Limits`/`Requests`
of the container and the rollout events).

## 10. kubectl get rs after a rollback - 2 points

```bash
kubectl rollout history deployment/guestbook
kubectl rollout undo deployment/guestbook
kubectl get rs
```

Paste the output of `kubectl get rs` after the rollback: the previous ReplicaSet is scaled
back up and the newer one is scaled to 0.

## Notes

- `deployment.yml` in this folder already contains the v2 image reference and CPU
  requests/limits required by the HPA; replace `<your-sn-labs-namespace>` first.
- The app also runs locally with `npm install && npm start` (http://localhost:3000) - it was
  tested that way, including adding guestbook entries.
