import Link from "next/link";

export function MissingPhoneNotice({ orderId }: { orderId: string }) {
  return (
    <p
      role="alert"
      className="no-print rounded-lg bg-[#f5e6e8]/90 px-4 py-2.5 text-xs font-medium text-[#7d434a]"
    >
      Cadastre o WhatsApp do cliente para enviar o link.{" "}
      <Link href={`/editar/${orderId}`} className="underline underline-offset-2">
        Editar OS
      </Link>
    </p>
  );
}
