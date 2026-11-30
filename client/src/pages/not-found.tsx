import { Heart } from "lucide-react";
import { Link } from "wouter";

export default function NotFound() {
  return (
    <div className="h-full flex items-center justify-center">
      <div className="text-center">
        <Heart className="w-16 h-16 text-emerald-300 mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2 gradient-text">Page Not Found</h1>
        <p className="text-sm text-muted-foreground mb-4">
          This page doesn't exist, but your advocacy does.
        </p>
        <Link href="/">
          <span className="text-sm text-primary hover:underline cursor-pointer">
            Back to Dashboard →
          </span>
        </Link>
      </div>
    </div>
  );
}
