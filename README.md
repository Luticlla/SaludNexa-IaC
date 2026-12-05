# SaludNexa Perú - Terraform Core
## Diagrama de AWSS


## Estructura

```text
.
├── .github/
│   └── workflows/
│       ├── validacion-pull-requests.yml
│       └── despliegue-development.yml
├── iac/
│   ├── bootstrap/
│   │   ├── main.tf
│   │   ├── variables.tf
│   │   ├── outputs.tf
│   │   ├── versions.tf
│   │   ├── backend.hcl.example
│   │   ├── politicas/despliegue.json.tftpl
│   │   ├── politicas/despliegue-servicios.json.tftpl
│   │   └── .terraform.lock.hcl
│   ├── envs/dev/
│   │   ├── main.tf
│   │   ├── outputs.tf
│   │   ├── variables.tf
│   │   ├── versions.tf
│   │   ├── providers.tf
│   │   ├── terraform.tfvars.example
│   │   ├── backend.hcl.example
│   │   └── .terraform.lock.hcl
│   └── modules/
│       ├── network/
│       ├── security/
│       ├── iam/
│       ├── ecr/
│       ├── ecs/
│       ├── alb/
│       ├── data/
│       ├── messaging/
│       ├── realtime/
│       └── monitoring/
├── README.md
├── .gitignore
└── .terraform-docs.yml
```

## Servicios

| Servicio | Ruta ALB | Puerto | CPU | Memoria | Mínimo | Máximo |
| --- | --- | --- | --- | --- | --- | --- |
| `citas-svc` | `/citas*` | 8000 | 512 | 1024 | 1 | 6 |
| `usuarios-svc` | `/usuarios*`, `/medicos*`, `/especialidades`, `/regiones`, `/docs*` | 8000 | 512 | 1024 | 1 | 4 |
| `pagos-svc` | `/pagos*` | 8000 | 512 | 1024 | 1 | 4 |
| `teleconsulta-svc` | `/teleconsulta*` | 8000 | 512 | 1024 | 1 | 4 |

Los cuatro servicios usan la misma imagen de la API (repositorio ECR `saludnexa-dev/api`) en el puerto `8000`, con `/health` como health check del ALB.

## Variables

| Variable | Tipo | Default | Descripción |
| --- | --- | --- | --- |
| `aws_region` | `string` | `"us-east-1"` | Región AWS del core. |
| `project` | `string` | `"SaludNexa"` | Nombre del proyecto usado como prefijo y en tags. |
| `environment` | `string` | `"dev"` | Nombre del entorno. |
| `vpc_cidr` | `string` | `"10.0.0.0/16"` | CIDR de la VPC. |
| `availability_zones` | `object` | `{ primary = "us-east-1a", secondary = "us-east-1b" }` | AZ primaria y AZ secundaria requerida por el ALB. |
| `public_subnet_cidrs` | `object` | `{ a = "10.0.1.0/24", b = "10.0.2.0/24" }` | CIDR de las dos subredes públicas. |
| `app_subnet_cidrs` | `object` | `{ a = "10.0.11.0/24", b = "10.0.12.0/24" }` | CIDR de las subredes privadas de aplicación (ECS), una por zona. |
| `database_subnet_cidrs` | `object` | `{ a = "10.0.21.0/24", b = "10.0.22.0/24" }` | CIDR de las subredes privadas de datos (RDS), una por zona y sin salida a internet. |
| `nat_gateway_per_az` | `bool` | `false` | `true`: un NAT por zona (alta disponibilidad). `false`: un solo NAT (más barato). |
| `enable_interface_endpoints` | `bool` | `false` | Crea los VPC endpoints de interfaz de SNS, SQS y Secrets Manager (cobran por hora). Los de S3 y DynamoDB (gateway, gratuitos) se crean siempre. |
| `enable_data` | `bool` | `false` | Crea RDS PostgreSQL 18 y las tablas de DynamoDB del chat y de prioridad de citas. RDS cobra por hora y tarda unos 10 minutos. |
| `enable_messaging` | `bool` | `false` | Crea el tema SNS de eventos de cita, las colas SQS con DLQ, las Lambdas `notificar` y `priorizar`, el grupo de recordatorios de Scheduler y las identidades de SES. Requiere `enable_data`. |
| `enable_realtime` | `bool` | `false` | Crea el chat (API Gateway WebSocket, Lambda y secreto que firma los pases) y da permiso de Chime a `teleconsulta-svc`. Requiere `enable_data`. |
| `sender_email` | `string` | `""` | Remitente de los avisos por correo; SES le envía un correo de verificación. Vacío: no se envían correos. |
| `test_emails` | `list(string)` | `[]` | Destinatarios a verificar en SES mientras esté en modo sandbox. |
| `enable_sms` | `bool` | `false` | La Lambda `notificar` también envía SMS. |
| `services` | `map(object)` | 4 servicios | Puerto (8000), rutas del ALB (hasta 5), CPU, memoria y límites de autoescalado por servicio. |
| `image_tag` | `string` | obligatorio | Tag de la imagen de la API en el repositorio ECR `saludnexa-dev/api`; los 4 servicios usan la misma. El workflow pasa el SHA del commit; para `destroy` sirve cualquier valor. |
| `certificate_arn` | `string` | `""` | ARN ACM para HTTPS; si está vacío se crea HTTP 80 solo para pruebas. |
| `health_check_path` | `string` | `"/health"` | Ruta de health check del ALB. |
| `health_check_matcher` | `string` | `"200"` | Códigos HTTP considerados sanos. |
| `log_retention_days` | `number` | `14` | Retención de los log groups de CloudWatch. |
| `ecr_image_retention_count` | `number` | `10` | Imágenes conservadas por el lifecycle de ECR. |
| `deployment_minimum_healthy_percent` | `number` | `100` | Porcentaje mínimo sano durante despliegues ECS. |
| `deployment_maximum_percent` | `number` | `200` | Porcentaje máximo de tareas durante despliegues ECS. |
| `cpu_target_value` | `number` | `60` | CPU objetivo del Target Tracking. |
| `scale_out_cooldown` | `number` | `60` | Cooldown de escala hacia arriba en segundos. |
| `scale_in_cooldown` | `number` | `300` | Cooldown de escala hacia abajo en segundos. |
| `cpu_alarm_threshold` | `number` | `80` | Umbral de CPU para la alarma sostenida. |
| `cpu_alarm_evaluation_periods` | `number` | `5` | Periodos de 60 segundos para disparar la alarma de CPU. |
| `alb_5xx_threshold_percent` | `number` | `0.1` | Porcentaje de errores 5xx del ALB que dispara la alarma. |
| `alb_5xx_evaluation_periods` | `number` | `2` | Periodos de 300 segundos para disparar la alarma 5xx. |
| `alarm_actions` | `list(string)` | `[]` | ARNs opcionales notificados por las alarmas. |
| `alert_email` | `string` | `""` | Correo que recibe las alarmas vía SNS; si está vacío no se crea la suscripción. |
| `tags` | `map(string)` | `{}` | Tags adicionales fusionados con los tags comunes. |

## Estado remoto (backend S3)

Todo el estado de Terraform vive en el bucket `saludnexa-bucket-dev` (`us-east-1`), versionado, cifrado, sin acceso público, solo por TLS y con bloqueo nativo de S3 (`use_lockfile = true`), que evita dos operaciones a la vez. Cada configuración tiene su propia clave:

| Clave | Configuración | Quién la modifica |
| --- | --- | --- |
| `saludnexa/dev/terraform.tfstate` | `iac/envs/dev` (la infraestructura de la app) | El rol de despliegue, desde GitHub Actions |
| `bootstrap/terraform.tfstate` | `iac/bootstrap` (bucket, rol y grupo del equipo) | Solo un administrador de la cuenta |

Ambas configuraciones declaran `backend "s3" {}` y reciben los valores con `-backend-config=backend.hcl`. Los `backend.hcl.example` son las plantillas versionadas; `backend.hcl` está en `.gitignore`.

### Bootstrap (una vez por cuenta, lo ejecuta un administrador)

`iac/bootstrap` crea lo que el resto necesita antes de existir:

- El bucket del estado, con `prevent_destroy`.
- El proveedor OIDC de GitHub (se importa si ya existe) y el rol `saludnexa-github-deploy`, que solo puede asumir el ambiente `dev` de este repositorio (subject inmutable `repo:OWNER@ID/REPO@ID:environment:dev`).
- Las políticas `saludnexa-dev-despliegue` (`politicas/despliegue.json.tftpl`: estado, red, cómputo, datos e IAM) y `saludnexa-dev-despliegue-servicios` (`politicas/despliegue-servicios.json.tftpl`: SQS, Lambda, Scheduler, SES, API Gateway y Secrets Manager) con los permisos mínimos del rol. Van en dos porque cada política administrada admite 6144 caracteres. No usa `AdministratorAccess`.
- El grupo `saludnexa-equipo` para que el equipo pueda hacer `plan`.

El provider solo opera en la cuenta de `aws_account_id`. La primera vez el bucket aún no existe, así que el estado empieza en local (`backend_override.tf`, ignorado por Git) y luego se migra al bucket:

```bash
cd iac/bootstrap
printf 'terraform {\n  backend "local" {}\n}\n' > backend_override.tf
terraform init
terraform plan
terraform apply

rm backend_override.tf
cp backend.hcl.example backend.hcl
terraform init -migrate-state -backend-config=backend.hcl   # responde "yes" para copiar el estado
rm terraform.tfstate terraform.tfstate.backup
terraform output
```

Las salidas son los valores de las variables del ambiente `dev` en GitHub. Cada servicio nuevo que se agregue a `iac/envs/dev` obliga a ampliar la política que corresponda en `politicas/` en el mismo cambio y a volver a aplicar el bootstrap.

## Trabajo en equipo

Los cambios se despliegan desde GitHub Actions, nunca desde una PC: rama → pull request hacia `development` → aprobación del despliegue en el ambiente `dev`.

Para revisar cambios con `plan` en local, cada integrante necesita su propio usuario IAM (lo crea el administrador de la cuenta y lo agrega al grupo `saludnexa-equipo`, que da lectura y permiso para el bloqueo del estado, no para modificarlo):

```bash
aws configure --profile saludnexa        # región us-east-1, formato json
cd iac/envs/dev
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
AWS_PROFILE=saludnexa terraform init -backend-config=backend.hcl
AWS_PROFILE=saludnexa terraform plan
```

El estado no se descarga: Terraform lo lee de S3 en cada `plan`. Desde el día 3 contendrá contraseñas, así que solo los integrantes que lo necesiten deben estar en el grupo.

## Despliegue con GitHub Actions y OIDC

El repositorio se despliega con GitHub Actions usando OpenID Connect: el workflow intercambia un token efímero por credenciales temporales del rol de IAM. No hay access keys ni secretos de AWS en el repositorio.

- Rama de despliegue: `development`. El ambiente `dev` de GitHub solo acepta esa rama.
- Ambiente de GitHub: `dev`, con el workflow de despliegue asociado.
- Variables del ambiente `dev` (se leen con `vars.`):

| Variable | Valor |
| --- | --- |
| `AWS_REGION` | `us-east-1` (región donde se despliega) |
| `AWS_ROLE_ARN` | Salida `github_deploy_role_arn` del bootstrap |
| `TF_STATE_BUCKET` | Salida `state_bucket` del bootstrap |
| `TF_STATE_REGION` | Salida `state_region` del bootstrap (región del bucket del estado) |

Flujo de trabajo:

1. Un pull request hacia `development` ejecuta `validacion-pull-requests.yml`: `terraform fmt -check -recursive`, `terraform init -backend=false` y `terraform validate`. No asume ningún rol de AWS.
2. Un push a `development` (o *Run workflow* en Actions) ejecuta `despliegue-development.yml`, que espera la aprobación del ambiente `dev`. Luego asume el rol con OIDC, inicializa el backend S3 con `TF_STATE_BUCKET` y `TF_STATE_REGION`, con bloqueo del estado, y valida. Crea primero el repositorio de ECR, construye y sube la imagen de la API con el SHA del commit como tag (si ya existe, no la vuelve a subir), y después genera el plan y lo aplica con `image_tag` igual a ese SHA. `concurrency` impide que dos despliegues corran a la vez.

## Costo y limpieza

- El costo de mantener el stack encendido es aproximado y depende de la región y del uso: NAT Gateway, ALB, tareas Fargate y almacenamiento del estado son los conceptos que más pesan. No hay cifras fijas en este documento.
- Ejecuta `terraform destroy` al terminar y crea un presupuesto de 1 USD en AWS Budgets para detectar consumos inesperados.
- Se requiere una cuenta con permiso para crear roles IAM y con acceso a `us-east-1`. AWS Academy Learner Lab no sirve para este despliegue.
- El estado vive en S3 y solo el rol de despliegue puede modificarlo; el bloqueo nativo evita ejecuciones simultáneas. Coordina quién aprueba despliegues y quién destruye.

## Alarmas

- Cada servicio tiene una alarma de CPU al 80 % sostenida durante 5 periodos de 60 segundos.
- El ALB tiene una alarma de tasa de errores 5xx (ALB y target) al 0,1 % durante 2 periodos de 300 segundos.
- Las alarmas notifican al tema SNS de monitoreo tanto al dispararse (`ALARM`) como al recuperarse (`OK`).
- La variable `alarm_actions` permite añadir ARNs de notificación adicionales.

## Monitoreo

El módulo `modules/monitoring` concentra la observabilidad del entorno:

- **Clave KMS** `alias/saludnexa-dev-observabilidad`: cifra los log groups de ECS, el tema SNS y el log group de los flow logs. Tiene rotación automática y ventana de borrado de 7 días. Su política separa los permisos de administración de la cuenta, de CloudWatch Logs (limitado a los log groups de la cuenta) y de CloudWatch Alarms.
- **Tema SNS** `saludnexa-dev-alertas`: cifrado con la clave anterior. Las alarmas de ECS y del ALB publican ahí al dispararse y al recuperarse. Si defines `alert_email`, se crea una suscripción por correo; AWS envía un correo de confirmación que debes aceptar. Si queda vacío, no se crea la suscripción.
- **Flow logs de la VPC**: se registra todo el tráfico (`ALL`) en el log group `/aws/vpc-flow-logs/saludnexa-dev`, con agregación de 600 segundos y la retención de `log_retention_days` (14 por defecto). Un rol dedicado escribe los logs y solo tiene permisos sobre ese log group.
- **Dashboard** `saludnexa-dev-operacion` en CloudWatch → Dashboards: CPU por servicio, tareas en ejecución (Container Insights), peticiones y errores 5xx del ALB.
