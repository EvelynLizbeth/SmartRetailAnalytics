import os
import subprocess
import time
from pathlib import Path
from google.adk.agents import Agent
from google.adk.tools import FunctionTool

HOST = os.getenv("AWS_HOST", "hadoop@ec2-100-58-102-136.compute-1.amazonaws.com")
KEY = os.getenv("AWS_KEY_PATH", r"C:\Users\Evelyn\Downloads\angela-aux\angela-aux.ppk")


def execute_query(sql: str, motor: str):
    motor = motor.upper().strip()
    inicio = time.time()

    sql_limpio = sql.replace("\n", " ")
    sql_limpio = sql_limpio.replace("\r", " ")
    print("SQL ORIGINAL:")
    print(sql)

    print("SQL LIMPIO:")
    print(sql_limpio)
    if motor == "HIVE":
        command = f'hive -S -e "{sql_limpio}"'
    elif motor == "SPARK":
        command = f'spark-sql -e "{sql_limpio}"'
    else:
        return {
            "motor": motor,
            "tiempo": round(time.time() - inicio, 2),
            "resultado": "",
            "error": f"Motor no soportado: {motor}",
        }

    cmd = [
        "plink",
        "-ssh",
        "-batch",
        "-i", KEY,
        HOST,
        command,
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=300,
        )
        tiempo = round(time.time() - inicio, 2)

        stdout = (result.stdout or "").strip()
        print("===== STDOUT =====")
        print(stdout)
        print("==================")
        stderr = (result.stderr or "").strip()
        return_code = getattr(result, "returncode", None)

        if return_code not in (0, None):
            error_message = f"El comando terminó con código de salida {return_code}"
            if stderr:
                error_message = f"{error_message}: {stderr}"
        elif stderr and "Hive Session ID" not in stderr and "session id" not in stderr.lower():
            error_message = stderr
        else:
            error_message = None

        output_path = Path(__file__).resolve().parent / "execution_result.txt"
        output_path.write_text(
            f"motor={motor}\nresultado={stdout}\nerror={error_message or ''}\nreturncode={return_code}\ncmd={' '.join(cmd)}\n",
            encoding="utf-8",
        )

        return {
            "motor": motor,
            "sql": sql,
            "tiempo": tiempo,
            "resultado": stdout,
            "error": error_message,
        }
    except FileNotFoundError as exc:
        return {
            "motor": motor,
            "tiempo": round(time.time() - inicio, 2),
            "resultado": "",
            "error": f"No se encontró plink o no está disponible en PATH: {exc}",
        }
    except subprocess.TimeoutExpired:
        return {
            "motor": motor,
            "tiempo": round(time.time() - inicio, 2),
            "resultado": "",
            "error": "La consulta tardó demasiado tiempo en responder",
        }
    except Exception as exc:
        return {
            "motor": motor,
            "tiempo": round(time.time() - inicio, 2),
            "resultado": "",
            "error": f"Fallo al ejecutar la consulta: {exc}",
        }


def run_hive(sql: str):
    return execute_query(sql, "HIVE")


def run_spark(sql: str):
    return execute_query(sql, "SPARK")


""""
def run_execution_with_summary(sql, motor):
    result = execute_query(sql, motor)

    return str(result)
"""
"""
def run_execution_with_summary(sql: str, motor: str):
    result = execute_query(sql, motor)

    if result.get("error"):
        return f"La consulta no pudo ejecutarse. Error: {result['error']}"

    if result.get("resultado"):
        return f"La consulta ha sido ejecutada. Resultado: {result['resultado']}"

    return "La consulta ha sido ejecutada."
"""

def run_execution_with_summary(sql: str, motor: str):
    resultado = execute_query(sql, motor)

    if resultado["error"]:
        return resultado

    return resultado

execution_agent = Agent(
    name="execution_agent",
    model="gemini-2.5-flash",
    output_key="execution_result",
    description="Ejecuta consultas SQL sobre un clúster EMR utilizando Hive o Spark.",
    tools=[
        FunctionTool(run_execution_with_summary),
    ],
    instruction="""


Recibirás:

motor:
HIVE o SPARK

sql:
consulta SQL

El motor y el SQL estarán disponibles en el contexto de la conversación.

Reglas:

- Si motor = HIVE usar obligatoriamente run_execution_with_summary con motor HIVE
- Si motor = SPARK usar obligatoriamente run_execution_with_summary con motor SPARK
- Ejecutar la consulta en AWS por SSH usando plink
- Debes devolver siempre el resultado de run_execution_with_summary como respuesta final.
- Si existe un resultado real de la consulta, inclúyelo en la respuesta final.
- Si la ejecución devuelve un aviso de sesión de Hive, no lo trates como error
- No finalices la conversación hasta haber ejecutado la consulta


Después de ejecutar la consulta debes devolver exactamente la información obtenida.

La respuesta debe contener:

- motor utilizado
- consulta SQL ejecutada
- resultado obtenido
- tiempo de ejecución
- error (solo si existe)

No inventes información.
No resumas el resultado.
Utiliza únicamente el contenido devuelto por run_execution_with_summary.
"""
)