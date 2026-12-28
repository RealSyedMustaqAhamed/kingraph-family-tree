# KinGraph — Family Tree & Far-Relative Kinship Engine

A full-stack **Java 21 (Spring Boot 3)** + **React.js (Vite)** family tree application with **English & Urdu (RTL)** support that lets users add family members by name, automatically infers close and distant relationships, computes genetic kinship similarity, and visually traces far-relative paths across multiple generations and branches.

## Core Algorithms & Data Structures (`backend/src/main/java/com/genome/familytree/dsa`)

1. **Typed Directed Multigraph (`FamilyGraph.java`)**:
   - Models individuals as vertices and stores only 3 canonical primitive edge types: `PARENT_OF` (directed DAG), `SPOUSE_OF` (symmetric), and `SIBLING_OF` (symmetric fallback when parents are not yet recorded).
   - Enforces DAG acyclicity via BFS reachability (`wouldCreateParentCycle`) before inserting any `PARENT_OF` edge.
2. **Lowest Common Ancestor (LCA) Matrix & Genealogical Degree (`KinshipEngine.java`)**:
   - Runs upward ancestor BFS from both individuals to compute `(u, v)` generation steps to all common ancestors.
   - Automatically classifies direct ancestors/descendants, full vs. half siblings, aunts/uncles, nieces/nephews, and far cousins (`degree = min(u, v) - 1`, `removed = |u - v|`, e.g., *2nd Cousin Once Removed*).
3. **Wright's Coefficient of Relationship & Inbreeding**:
   - Computes exact shared genetic kinship percentage across vertex-disjoint simple ancestor path pairs: $R(A, B) = \sum (0.5)^{L_1 + L_2}$, plus offspring inbreeding coefficient $F$.
4. **Bidirectional BFS + Symbolic Path Grammar Reducer**:
   - Finds shortest paths across `PARENT`, `CHILD`, `SPOUSE`, and `SIBLING` edges in $O(b^{d/2})$ for in-laws, step-relatives, and arbitrarily far compound affinity chains (e.g., *Brother-in-law*, *Mother-in-law*, *Wife's 2nd Cousin*).
5. **Topological Generation Layout (`GenerationLayout.java`)**:
   - Assigns normalized generation bands via constraint relaxation and orders nodes per generation using parent-barycenter sorting with adjacent spouse clustering.

## Privacy & Deployment Modes

KinGraph keeps personal family trees strictly private: local database files (`backend/data/`) and saved `.kingraph.json` files (`projects/`) are excluded via `.gitignore` and `.dockerignore`.

### 1. GitHub Pages (100% Browser-Private Mode)
- Runs the full Kinship Engine (`frontend/src/dsa/browserEngine.js`) directly inside your browser.
- Every family tree, edit, saved project, and `.kingraph.json` import stays strictly inside your browser's `localStorage` — **nothing is ever sent to or stored on any server**.
- Deployed automatically via `.github/workflows/deploy-pages.yml` on pushes to `main`.

### 2. Full-Stack Java + React Docker / Render Hosting (With Passcode Lock)
- Uses the multi-stage `Dockerfile` and `render.yaml` Blueprint to package React + Spring Boot 3 into one service.
- Starts completely empty (zero family data preloaded).
- Set `KINGRAPH_ACCESS_CODE` in your host environment variables (e.g., Render Dashboard → Environment) to lock all `/api/*` endpoints behind a private passcode dialog.

## Running Locally

### 1. Backend (Java 21 + Maven)
```powershell
cd backend
mvn spring-boot:run
```
Runs on `http://localhost:8080` with file-persisted H2 storage (`./data/familytree`).

### 2. Frontend (React.js + Vite)
```powershell
cd frontend
npm install
npm run dev
```
Runs on `http://localhost:5173` (proxies `/api` to `http://localhost:8080`).

### 3. Tests
```powershell
cd backend
mvn test
```
