import { PackageCheck, Truck } from "lucide-react";
import { ContentCard, ContentPage } from "./components/content-page";

export function ShippingInfoPage() {
  return (
    <ContentPage
      eyebrow="Entregas en Perú"
      title="Seguimiento de tu pedido"
      description="En este prototipo los despachos se registran manualmente; no hay integración con empresas de transporte."
      icon={PackageCheck}
    >
      <div className="grid gap-5 md:grid-cols-2">
        <ContentCard className="p-6 sm:p-7">
          <Truck className="h-8 w-8 text-[#e94727]" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-bold">Preparación y envío</h2>
          <p className="mt-2 text-slate-600">Después de aprobar la referencia de pago ficticia, el personal marca el pedido como preparado y registra un transportista y código al enviarlo.</p>
        </ContentCard>
        <ContentCard className="p-6 sm:p-7">
          <PackageCheck className="h-8 w-8 text-[#e94727]" aria-hidden="true" />
          <h2 className="mt-4 text-xl font-bold">Consulta en tu cuenta</h2>
          <p className="mt-2 text-slate-600">Inicia sesión y abre «Mis pedidos» para consultar sus estados y datos de entrega. El prototipo no calcula tarifas ni plazos de transporte y no realiza cobros.</p>
        </ContentCard>
      </div>
    </ContentPage>
  );
}
