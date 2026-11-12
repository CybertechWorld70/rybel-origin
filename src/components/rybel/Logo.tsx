import logo from "@/assets/rybel-logo.jpeg.asset.json";
import logoLight from "@/assets/rybel-logo-light.jpeg.asset.json";
export function Logo({ variant = "dark", className = "" }: { variant?: "dark" | "light"; className?: string }) {
  return <img src={(variant === "dark" ? logo : logoLight).url} alt="Rybel" className={`h-9 w-auto rounded-md ${className}`} />;
}
