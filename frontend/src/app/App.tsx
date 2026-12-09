import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "../auth/ProtectedRoute";
import AppLayout from "../components/AppLayout";
import HomePage from "../pages/HomePage";
import PlaceholderPage from "../pages/PlaceholderPage";
import RoleLandingPage from "../pages/RoleLandingPage";
import SignInPage from "../pages/SignInPage";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route
          path="request"
          element={
            <PlaceholderPage
              eyebrow="Community support"
              title="Request help"
              description="The public request form will be built in the next frontend step."
            />
          }
        />
        <Route
          path="track"
          element={
            <PlaceholderPage
              eyebrow="Request updates"
              title="Track a request"
              description="Request ID lookup will be added after request intake."
            />
          }
        />
        <Route element={<ProtectedRoute roles={["volunteer"]} />}>
          <Route path="volunteer" element={<RoleLandingPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator" element={<RoleLandingPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["platform_admin"]} />}>
          <Route path="admin" element={<RoleLandingPage />} />
        </Route>
        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Route>
    </Routes>
  );
}
