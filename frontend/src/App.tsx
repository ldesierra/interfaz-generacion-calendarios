import { BrowserRouter, Route, Routes } from "react-router-dom";
import { BackHome } from "./components/BackHome";
import { ThemeToggle } from "./components/ThemeToggle";
import { GeneracionPage } from "./pages/GeneracionPage";
import { HomePage } from "./pages/HomePage";
import { ModificacionPage } from "./pages/ModificacionPage";
import { ValidacionPage } from "./pages/ValidacionPage";

function App() {
  return (
    <BrowserRouter>
      <BackHome />
      <ThemeToggle />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/generacion" element={<GeneracionPage />} />
        <Route path="/modificacion" element={<ModificacionPage />} />
        <Route path="/validacion" element={<ValidacionPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
