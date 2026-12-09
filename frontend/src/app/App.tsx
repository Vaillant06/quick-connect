import { Route, Routes } from "react-router-dom";
import AppLayout from "../components/AppLayout";
import HomePage from "../pages/HomePage";
import PlaceholderPage from "../pages/PlaceholderPage";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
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
        <Route
          path="sign-in"
          element={
            <PlaceholderPage
              eyebrow="Volunteer and staff access"
              title="Sign in"
              description="Role-based sign-in will be added in the authentication step."
            />
          }
        />
        <Route
          path="*"
          element={
            <PlaceholderPage
              eyebrow="Page not found"
              title="We can’t find that page"
              description="The link may have changed or the page may not exist yet."
            />
          }
        />
      </Route>
    </Routes>
  );
}
