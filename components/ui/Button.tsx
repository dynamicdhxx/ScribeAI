import { ButtonHTMLAttributes, PropsWithChildren } from "react";
import { cva } from "class-variance-authority";
import { cn } from "../../lib/utils";

const buttonStyles = cva(
    "rounded-md px-3 py-2 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-primary-500",
    {
        variants: {
            variant: {
                primary: "bg-primary-600 text-white hover:bg-primary-700",
                secondary: "bg-gray-100 text-gray-900 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-50",
                destructive: "bg-red-600 text-white hover:bg-red-700"
            }
        },
        defaultVariants: {
            variant: "primary"
        }
    }
);

export function Button({ variant, className, ...props }: PropsWithChildren<ButtonHTMLAttributes<HTMLButtonElement>> & { variant?: "primary" | "secondary" | "destructive" }) {
    return <button className={cn(buttonStyles({ variant }), className)} {...props} />;
}