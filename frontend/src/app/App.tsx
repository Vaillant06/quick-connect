import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "../auth/ProtectedRoute";
import AppLayout from "../components/AppLayout";
import CoordinatorMapPage from "../pages/CoordinatorMapPage";
import CoordinatorRequestBoardPage from "../pages/CoordinatorRequestBoardPage";
import CoordinatorNotificationsPage from "../pages/CoordinatorNotificationsPage";
import CoordinatorRequestManagementPage from "../pages/CoordinatorRequestManagementPage";
import CoordinatorVolunteerManagementPage from "../pages/CoordinatorVolunteerManagementPage";
import HomePage from "../pages/HomePage";
import ForgotPasswordPage from "../pages/ForgotPasswordPage";
import PlatformAdminPage from "../pages/PlatformAdminPage";
import RequestPage from "../pages/RequestPage";
import ResetPasswordPage from "../pages/ResetPasswordPage";
import TrackRequestPage from "../pages/TrackRequestPage";
import VolunteerAssignmentsPage from "../pages/VolunteerAssignmentsPage";
import VolunteerNotificationsPage from "../pages/VolunteerNotificationsPage";
import SignInPage from "../pages/SignInPage";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route
          path="request"
          element={<RequestPage />}
        />
        <Route
          path="track"
          element={<TrackRequestPage />}
        />
        <Route element={<ProtectedRoute roles={["volunteer"]} />}>
          <Route path="volunteer" element={<VolunteerAssignmentsPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["volunteer"]} />}>
          <Route path="volunteer/notifications" element={<VolunteerNotificationsPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator" element={<CoordinatorRequestBoardPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator/map" element={<CoordinatorMapPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator/notifications" element={<CoordinatorNotificationsPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator/requests" element={<CoordinatorRequestManagementPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["coordinator"]} />}>
          <Route path="coordinator/volunteers" element={<CoordinatorVolunteerManagementPage />} />
        </Route>
        <Route element={<ProtectedRoute roles={["platform_admin"]} />}>
          <Route path="admin" element={<PlatformAdminPage />} />
        </Route>
        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />
      </Route>
    </Routes>
  );
}
