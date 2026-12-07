import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import OwnerDashboard from "@/pages/hub/OwnerDashboard";
import Activate from "./pages/auth/Activate";
import SiteLayout from "@/components/layout/SiteLayout";
import AccountHome from "./pages/auth/AccountHome";
import RequireAuth from "@/components/auth/RequireAuth";
import ProfilePage from "./pages/auth/ProfilePage";
import SecurityPage from "./pages/auth/SecurityPage";
import AuthPage from "./pages/auth/AuthPage";
import PasswordResetComplete from "./pages/auth/PasswordResetComplete";
import PasswordResetRequest from "./pages/auth/PasswordResetRequest";
import VerifySignIn from "./pages/auth/VerifySignIn";
import AccountAddress from "./pages/store/AccountAddress";
import StorefrontShell from "@/components/store/StorefrontShell";
import OrderDetail from "./pages/store/OrderDetail";
import MyOrders from "./pages/store/MyOrders";
import CartPage from "./pages/store/CartPage";
import CheckoutPage from "./pages/store/CheckoutPage";
import OrderConfirmation from "./pages/store/OrderConfirmation";
import OrderRequestLink from "./pages/store/OrderRequestLink";
import PolicyPage from "./pages/store/PolicyPage";
import ProductDetail from "./pages/store/ProductDetail";
import StorePage from "./pages/store/StorePage";
import StoreBrowse from "./pages/store/StoreBrowse";
import MyHub from "./pages/hub/MyHub";
import Insights from "./pages/hub/Insights";
import NewArrivals from "./pages/store/NewArrivals";

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
    {/* BrowserRouter wraps the other providers so anything added below it can use Link,
        useNavigate and useLocation. Nesting it innermost puts every provider outside the
        router, where those hooks throw. Add new providers inside it; keep Routes last. */}
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth/activate" element={<SiteLayout><Activate /></SiteLayout>} />
            <Route path="/account" element={<RequireAuth><SiteLayout><AccountHome /></SiteLayout></RequireAuth>} />
            <Route path="/account/profile" element={<RequireAuth><SiteLayout><ProfilePage /></SiteLayout></RequireAuth>} />
            <Route path="/account/security" element={<RequireAuth><SiteLayout><SecurityPage /></SiteLayout></RequireAuth>} />
            <Route path="/login" element={<SiteLayout><AuthPage /></SiteLayout>} />
            <Route path="/auth/reset/complete" element={<SiteLayout><PasswordResetComplete /></SiteLayout>} />
            <Route path="/auth/reset" element={<SiteLayout><PasswordResetRequest /></SiteLayout>} />
            <Route path="/verify-sign-in" element={<SiteLayout><VerifySignIn /></SiteLayout>} />
            <Route path="/account/address" element={<RequireAuth><StorefrontShell><AccountAddress /></StorefrontShell></RequireAuth>} />
            <Route path="/account/orders/:id" element={<RequireAuth><StorefrontShell><OrderDetail /></StorefrontShell></RequireAuth>} />
            <Route path="/account/orders" element={<RequireAuth><StorefrontShell><MyOrders /></StorefrontShell></RequireAuth>} />
            <Route path="/cart" element={<StorefrontShell><CartPage /></StorefrontShell>} />
            <Route path="/checkout" element={<StorefrontShell><CheckoutPage /></StorefrontShell>} />
            <Route path="/checkout/confirmation" element={<StorefrontShell><OrderConfirmation /></StorefrontShell>} />
            <Route path="/order-request" element={<StorefrontShell><OrderRequestLink /></StorefrontShell>} />
            <Route path="/privacy" element={<StorefrontShell><PolicyPage /></StorefrontShell>} />
            <Route path="/returns" element={<StorefrontShell><PolicyPage /></StorefrontShell>} />
            <Route path="/shipping" element={<StorefrontShell><PolicyPage /></StorefrontShell>} />
            <Route path="/terms" element={<StorefrontShell><PolicyPage /></StorefrontShell>} />
            <Route path="/store/product/:id" element={<StorefrontShell><ProductDetail /></StorefrontShell>} />
            <Route path="/store" element={<StorefrontShell><StorePage /></StorefrontShell>} />
            <Route path="/store/browse" element={<StorefrontShell><StoreBrowse /></StorefrontShell>} />
            <Route path="/hub" element={<RequireAuth><StorefrontShell><MyHub /></StorefrontShell></RequireAuth>} />
            <Route path="/insights" element={<RequireAuth><StorefrontShell><Insights /></StorefrontShell></RequireAuth>} />
            <Route path="/new-arrivals" element={<StorefrontShell><NewArrivals /></StorefrontShell>} />
            <Route path="/owner" element={<RequireAuth><StorefrontShell><OwnerDashboard /></StorefrontShell></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Routes>

        </TooltipProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </ThemeProvider>
);

export default App;
