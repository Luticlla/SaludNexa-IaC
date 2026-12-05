import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";

initMercadoPago(import.meta.env.VITE_MP_CLAVE_PUBLICA, { locale: "es-PE" });

export default function PagoMercadoPago({ monto, email, onToken }) {
  return (
    <CardPayment
      initialization={{ amount: monto, payer: { email } }}
      onSubmit={async (datos) => {
        await onToken({
          token: datos.token,
          payment_method_id: datos.payment_method_id,
          installments: datos.installments,
        });
      }}
      onError={(error) => console.error("Error del formulario de pago", error)}
    />
  );
}
